import {createSignalProtocolClient,ProtocolAddress,type Ciphertext,type PreKeyBundle,type SignalProtocolLocalStore} from '@open-e2ee/signal-protocol-sdk';
import {createCompositeIdentityV1,generateEcSignedPreKey,generateEcOneTimePreKeys,generateKyberLastResortPreKey,generateKemOneTimePreKeys} from '@open-e2ee/signal-protocol-sdk/keys';
import {type createChatV3Transport,canonical,type Json,type RemoteDevice} from './chatV3Transport';
import {hex} from './chatCrypto';
import {callProofText,verifyCallProof,type CallContext,type CallState,type CallMode} from './callProtocol';
import {MEDIA_CHUNK,MEDIA_MAX,sealMedia,openMedia,mediaDigest,encode64,decode64,cleanName,mediaMime,validPointer,type MediaPointer} from './mediaCrypto';
import {bytesToBase64} from '@open-e2ee/signal-protocol-sdk/encoding';
const address=(id:string)=>ProtocolAddress.create('ferv-'+id,1);
async function parallel(n:number,width:number,fn:(i:number)=>Promise<unknown>){let next=0;await Promise.all(Array.from({length:Math.min(width,n)},async()=>{while(next<n){const i=next++;await fn(i);}}));}
const prefix=(requestId:string)=>'ferv.v3.message.'+encodeURIComponent(requestId)+'.';
const key=(requestId:string,from:string,id:string)=>prefix(requestId)+from+'.'+id;
const pinKey=(uid:string,id:string)=>'ferv.v3.pin.'+uid+'.'+id;
const sameIdentity=(a:unknown,b:unknown)=>canonical(a as Json)===canonical(b as Json);
const MAX_TEXT=2000,ROTATION=2*86400000;
type Copy={targetDevice:string;ciphertext:Ciphertext;sent:boolean};
export type LocalChatMessage={id:string;requestId:string;from:string;to:string;text:string;createdAt:number;status:'pending'|'sent'|'delivered'|'received';copies?:Copy[];targetDevices?:string[];error?:string;waiting?:boolean;media?:MediaPointer;reply?:Reply};
// Resposta a uma mensagem (como no WhatsApp): guarda id, autor e um trecho do texto.
export type Reply={id:string;from:string;text:string};
export function validReply(x:unknown):Reply|undefined{const r=x as Reply;return r&&typeof r==='object'&&typeof r.id==='string'&&/^[a-f0-9]{32}$/.test(r.id)&&typeof r.from==='string'&&r.from.length<=128&&typeof r.text==='string'&&r.text.length<=200?{id:r.id,from:r.from,text:r.text}:undefined;}
type Resolve={deviceId:string|null;registered:boolean;revoked:boolean};
type Incoming={senderUid:string;senderDevice:string;senderProtocolDevice:number;requestId:string;messageId:string;ciphertext:string;createdAt:number};
export type Store=SignalProtocolLocalStore & {close():Promise<void>};
export type RuntimeEnvironment={hash:(s:string)=>Promise<string>;random:(n:number)=>Promise<Uint8Array>;assertSession:()=>void};
type Client=Awaited<ReturnType<typeof createSignalProtocolClient>>;
type Transport=ReturnType<typeof createChatV3Transport>;
function publicSigned(k:{keyId:number;publicKey:string;signature:string}){return {keyId:k.keyId,publicKey:k.publicKey,signature:k.signature};}
export class ChatV3Runtime{
 private client:Client|null=null;
 private actor:string|null=null;
 private queue:Promise<unknown>=Promise.resolve();
 private closed=false;
 // Aparelhos do contato em cache por alguns minutos: corta idas ao servidor em cada envio/recebimento.
 private devCache=new Map<string,{at:number;devices:RemoteDevice[]}>();
 // Mensagens que acabaram de ser escritas e ainda estão na fila de gravação: aparecem no histórico na hora.
 private fresh=new Map<string,LocalChatMessage>();
 private inboxV2:boolean|undefined;
 constructor(private readonly uid:string,private readonly storage:Store,private readonly transport:Transport,private readonly env:RuntimeEnvironment){}
 get publicKey(){return this.transport.publicKey;}
 get deviceId(){return this.actor;}
 private exclusive<T>(fn:()=>Promise<T>):Promise<T>{
  const next=this.queue.then(()=>{if(this.closed)throw new Error('Chat fechado.');this.env.assertSession();return fn();});
  this.queue=next.catch(()=>{});return next;
 }
 private call<T>(operation:string,payload:{[key:string]:Json}){
  if(!this.actor)throw new Error('Ative este aparelho primeiro.');
  return this.transport.call<T>(operation,this.actor,payload);
 }
 resolve(){return this.exclusive(()=>this.resolveInternal());}
 private async resolveInternal(){
  const resolved=await this.transport.call<Resolve>('resolveDevice',null,{signingPublicKey:this.publicKey});
  if(resolved.revoked)throw new Error('Este aparelho foi revogado.');
  if(resolved.deviceId){
   if(this.actor&&this.actor!==resolved.deviceId)throw new Error('Identidade do aparelho mudou.');
   this.actor=resolved.deviceId;
   if(!this.client)this.client=await createSignalProtocolClient({identity:{userId:address(this.actor).userId,deviceId:1},adapters:{storage:this.storage},logger:{}});
  }
  return resolved;
 }
 enroll(){return this.exclusive(async()=>{
  const current=await this.resolveInternal();if(current.deviceId)return current;
  if(current.registered)throw new Error('Vincule este aparelho em vez de criar outra identidade.');
  await this.transport.enroll();return this.resolveInternal();
 });}
 // Entrar num celular novo assume a conta (os aparelhos anteriores são desativados), como no WhatsApp.
 replace(){return this.exclusive(async()=>{
  const current=await this.resolveInternal();if(current.deviceId)return current;
  if(!current.registered){await this.transport.enroll();return this.resolveInternal();}
  await this.transport.call('replace',null,{signingPublicKey:this.publicKey});return this.resolveInternal();
 });}
 requestLink(){return this.exclusive(()=>this.transport.call('requestLink',null,{signingPublicKey:this.publicKey}));}
 listLinks(){return this.exclusive(()=>this.call<{links:{signingPublicKey:string;expiresAt:number}[]}>('listLinks',{}));}
 approveLink(signingPublicKey:string){return this.exclusive(()=>this.call('approveLink',{signingPublicKey}));}
 listOwnDevices(){return this.exclusive(()=>this.call<{devices:RemoteDevice[]}>('listOwnDevices',{}));}
 revoke(target:string){return this.exclusive(()=>this.call('revoke',{target}));}
 peerDevices(peer:string,requestId:string,force=false){return this.exclusive(()=>this.peerDevicesInternal(peer,requestId,force));}
 private async peerDevicesInternal(peer:string,requestId:string,force=false){
  const k=peer+'|'+requestId,hit=this.devCache.get(k);
  if(!force&&hit&&Date.now()-hit.at<300000)return hit.devices;
  const devices=(await this.call<{devices:RemoteDevice[]}>('listPeerDevices',{targetUid:peer,requestId})).devices;
  // Contato sem aparelho pronto: não guarda, para perceber logo quando ele abrir o app.
  if(devices.some(d=>d.identity))this.devCache.set(k,{at:Date.now(),devices});else this.devCache.delete(k);
  return devices;
 }
 private forget(peer:string,requestId:string){this.devCache.delete(peer+'|'+requestId);}
 async safetyCode(peer:string,remote:RemoteDevice,requestId:string){
  if(!remote.identity||!this.actor)throw new Error('Chave do contato indisponível.');
  const own=await this.storage.getIdentityKey();if(!own)throw new Error('Chave local indisponível.');
  const pair=[canonical([this.uid,this.actor,createCompositeIdentityV1(own)] as unknown as Json),canonical([peer,remote.deviceId,remote.identity] as unknown as Json)].sort();
  return (await this.env.hash(canonical(['FERV-V3-safety',requestId,...pair]))).slice(0,32).match(/.{4}/g)!.join(' ');
 }
 async verified(peer:string,remote:RemoteDevice){
  if(!remote.identity)return false;const stored=await this.storage.getMetadata(pinKey(peer,remote.deviceId));
  if(stored&&!sameIdentity(JSON.parse(stored),remote.identity))throw new Error('Chave do contato mudou. Envio bloqueado.');
  if(!stored)return false;
  const sdk=await this.storage.getContactIdentity(address(remote.deviceId));
  return sdk?.trustState==='VERIFIED'&&sameIdentity(sdk.identity,remote.identity);
 }
 verify(peer:string,remote:RemoteDevice){return this.exclusive(()=>this.trust(peer,remote));}
 // Confiança no primeiro uso (como no WhatsApp): o aparelho do contato é aceito sozinho na primeira vez.
 // Se a chave de um aparelho já aceito mudar, verified() lança erro e nada é enviado para ele.
 private async trust(peer:string,remote:RemoteDevice){
  if(!remote.identity)throw new Error('Contato sem identidade.');
  if(await this.verified(peer,remote))return;
  const addr=address(remote.deviceId),identity=remote.identity as PreKeyBundle['identity'];
  const prior=await this.storage.getContactIdentity(addr);
  if(prior&&!sameIdentity(prior.identity,identity))throw new Error('Identidade criptográfica do contato mudou.');
  await this.storage.saveContactIdentity(addr,identity);
  await this.storage.verifyContactIdentity(addr,identity);
  await this.storage.setMetadata(pinKey(peer,remote.deviceId),JSON.stringify(remote.identity));
 }
 async checkCallPeer(c:CallState,peer:string,requestId:string,remote:RemoteDevice){
  if(c.requestId!==requestId||!remote.identity||!await this.verified(peer,remote))throw Error('Contato não verificado.');
  const caller=c.caller===this.uid&&c.callerDevice===this.actor&&c.callee===peer&&c.calleeDevice===remote.deviceId;
  const callee=c.callee===this.uid&&c.calleeDevice===this.actor&&c.caller===peer&&c.callerDevice===remote.deviceId;
  if(!caller&&!callee)throw Error('Chamada de outro aparelho.');
  if(callee&&c.offer)verifyCallProof(c,'offer',c.offer,c.offerProof,remote.identity.ed25519PublicKey);
  if(caller&&c.answer)verifyCallProof(c,'answer',c.answer,c.answerProof!,remote.identity.ed25519PublicKey);
 }
 startCall(requestId:string,peer:string,remote:RemoteDevice,mode:CallMode,offer:string){return this.exclusive(async()=>{
  if(this.actor&&remote.identity)await this.trust(peer,remote);
  if(!this.actor||!await this.verified(peer,remote))throw Error('Aparelho do contato indisponível.');
  const c:CallContext={callId:hex(await this.env.random(16)),requestId,caller:this.uid,callerDevice:this.actor,callee:peer,calleeDevice:remote.deviceId,mode};
  const proof=this.transport.signDevice(callProofText(c,'offer',offer));
  return this.call<CallState>('callStart',{callId:c.callId,requestId,targetUid:peer,targetDevice:remote.deviceId,mode,offer,proof});
 });}
 pollCall(callId:string){return this.exclusive(()=>this.call<CallState>('callPoll',{callId}));}
 acceptCall(c:CallState,peer:string,requestId:string,remote:RemoteDevice,answer:string){return this.exclusive(async()=>{
  await this.checkCallPeer(c,peer,requestId,remote);if(c.callee!==this.uid||c.state!=='ringing')throw Error('Chamada indisponível.');
  const proof=this.transport.signDevice(callProofText(c,'answer',answer));
  return this.call<CallState>('callAccept',{callId:c.callId,answer,proof});
 });}
 endCall(callId:string,decline=false){return this.exclusive(()=>this.call<CallState>(decline?'callDecline':'callEnd',{callId}));}
 maintain(){return this.exclusive(async()=>{
  const status=await this.call<{version:number;remaining:number;rotatedAt:number}>('bundleStatus',{});
  if(status.remaining>=3&&Date.now()-status.rotatedAt<ROTATION)return;
  const identity=await this.storage.getIdentityKey();if(!identity)throw new Error('Identidade não encontrada.');
  // Stable monotonic range. Never reuse prekeys when retrying a publication.
  const next=Number(await this.storage.getMetadata('ferv.v3.keyCounter')??'1000')+100;
  if(!Number.isSafeInteger(next)||next>2147483500)throw new Error('Limite de rotação de chaves.');
  await this.storage.setMetadata('ferv.v3.keyCounter',String(next));
  const signed=await generateEcSignedPreKey(identity,next),ec=await generateEcOneTimePreKeys(10,next+1);
  const kemLast=await generateKyberLastResortPreKey(identity,next+20),kem=await generateKemOneTimePreKeys(identity,10,next+21);
  await this.storage.storeEcSignedPreKey(signed);await this.storage.storeEcOneTimePreKeys(ec);
  await this.storage.storeKyberPreKey(kemLast);await this.storage.storeKemOneTimePreKeys(kem);
  const bundles=ec.map((e,i)=>({registrationId:identity.registrationId,deviceId:1,identity:createCompositeIdentityV1(identity),ecSignedPreKey:publicSigned(signed),ecOneTimePreKey:{keyId:e.keyId,publicKey:e.publicKey},kemOneTimePreKey:publicSigned(kem[i])}));
  await this.call('publishBundle',{version:status.version+1,bundles:bundles as unknown as Json});
 });}
 private requireClient(){if(!this.client||!this.actor)throw new Error('Aparelho não ativado.');return this.client;}
 private async save(m:LocalChatMessage){await this.storage.setMetadata(key(m.requestId,m.from,m.id),JSON.stringify(m));}
 private async get(requestId:string,from:string,id:string){const raw=await this.storage.getMetadata(key(requestId,from,id));return raw?JSON.parse(raw) as LocalChatMessage:null;}
 // Leitura local: não espera a fila de rede, então a conversa abre e atualiza na hora.
 history(requestId:string){return (async()=>{
  if(this.closed)throw new Error('Chat fechado.');
  if(!this.storage.listMetadataKeys)throw new Error('Armazenamento de histórico indisponível.');
  const result:LocalChatMessage[]=[];let after:string|undefined;
  for(;;){const names=await this.storage.listMetadataKeys({prefix:prefix(requestId),...(after?{after}:{}),limit:100});
   for(const name of names){const raw=await this.storage.getMetadata(name);if(raw){const row=JSON.parse(raw) as LocalChatMessage;if(row.requestId===requestId)result.push(row);}}
   if(names.length<100)break;after=names[names.length-1];
  }
  for(const f of this.fresh.values())if(f.requestId===requestId&&!result.some(r=>r.id===f.id))result.push({...f});
  return result.sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id));
 })();}
 // Igual WhatsApp: a mensagem entra no histórico na hora (só gravação local) e a entrega segue em segundo plano, na fila.
 async send(requestId:string,peer:string,text:string,reply?:Reply){
  if(this.closed)throw new Error('Chat fechado.');
  const body=text.trim();if(!body||body.length>MAX_TEXT)throw new Error('Mensagem inválida.');
  const id=hex(await this.env.random(16)),row:LocalChatMessage={id,requestId,from:this.uid,to:peer,text:body,createdAt:Date.now(),status:'pending',copies:[],targetDevices:[],...(reply?{reply}:{})};
  this.fresh.set(id,{...row});
  void this.exclusive(async()=>{try{await this.save(row);}finally{this.fresh.delete(id);}return this.resend(row);}).catch(()=>{});
  return row;
 }
 // Resolve quando tudo que já está na fila de rede terminou.
 settled(){return this.exclusive(async()=>{}).catch(()=>{});}
 private async sendInternal(requestId:string,peer:string,text:string,media?:MediaPointer,expectedDevice?:string){
  const client=this.requireClient(),body=text.trim();if(!body||body.length>MAX_TEXT)throw new Error('Mensagem inválida.');
  const all=await this.peerDevicesInternal(peer,requestId),devices=all.filter(d=>d.identity);
  if(expectedDevice&&(devices.length!==1||devices[0].deviceId!==expectedDevice))throw new Error('Aparelhos mudaram; transferência direta cancelada.');
  const id=hex(await this.env.random(16)),row:LocalChatMessage={id,requestId,from:this.uid,to:peer,text:body,createdAt:Date.now(),status:'pending',copies:[],targetDevices:devices.map(d=>d.deviceId),...(media?{media}:{})};
  // Persist the draft before advancing any ratchet. Ciphertext is persisted
  // before network send; retry uses exactly the same ciphertext and ID.
  await this.save(row);
  // Contato ainda sem aparelho com chave publicada: a mensagem fica na fila (relógio) e sai sozinha depois.
  if(!devices.length){row.waiting=true;await this.save(row);return row;}
  try{for(const d of devices)await this.trust(peer,d);await this.prepareCopies(row,devices,client);await this.deliver(row);}
  catch(e){row.error=e instanceof Error?e.message:'Falha no envio';await this.save(row);}
  return row;
 }
 // Reenvia uma mensagem pendente para os aparelhos ativos do contato agora. Sem aparelho pronto, continua na fila sem erro.
 private async resend(row:LocalChatMessage,again=false):Promise<LocalChatMessage>{
  try{
   const devices=(await this.peerDevicesInternal(row.to,row.requestId)).filter(d=>d.identity);
   if(!devices.length){delete row.error;row.waiting=true;await this.save(row);return row;}
   delete row.waiting;
   for(const d of devices)await this.trust(row.to,d);
   const ids=devices.map(d=>d.deviceId);
   // Aparelhos do contato mudaram desde que a mensagem foi escrita: cifra de novo só para os atuais.
   row.copies=(row.copies??[]).filter(c=>ids.includes(c.targetDevice));row.targetDevices=ids;
   await this.prepareCopies(row,devices,this.requireClient());await this.deliver(row);
  }catch(e){
   this.forget(row.to,row.requestId);
   // Lista de aparelhos em cache pode estar velha (contato trocou de celular): tenta já de novo com a lista do servidor.
   if(!again)return this.resend(row,true);
   row.error=e instanceof Error?e.message:'Falha no envio';await this.save(row);
  }
  return row;
 }
 // Entrega todas as mensagens pendentes desta conversa (ou de todas, sem requestId).
 flushPending(requestId?:string){return this.exclusive(async()=>{
  if(!this.client||!this.storage.listMetadataKeys)return 0;
  const base=requestId?prefix(requestId):'ferv.v3.message.';let after:string|undefined,sent=0;
  for(;;){const names=await this.storage.listMetadataKeys({prefix:base,...(after?{after}:{}),limit:100});
   for(const name of names){const raw=await this.storage.getMetadata(name);if(!raw)continue;const row=JSON.parse(raw) as LocalChatMessage;
    if(row.from===this.uid&&row.status==='pending'&&(!requestId||row.requestId===requestId)){const r=await this.resend(row);if(r.status==='sent')sent++;}}
   if(names.length<100)break;after=names[names.length-1];
  }
  return sent;
 });}
 private async uploadMedia(requestId:string|null,peer:string|null,devices:RemoteDevice[],file:{data:Uint8Array;name:string;mime:string},albumId:string|null){
  if(file.data.length>MEDIA_MAX||!file.data.length)throw new Error('Limite de arquivo: 2 MB.');
  const secret=await this.env.random(32),nonce=await this.env.random(24),mediaId=hex(await this.env.random(16));
  const data=sealMedia(file.data,secret,nonce);
  const media:MediaPointer={v:1,owner:this.uid,mediaId,name:cleanName(file.name),mime:mediaMime(file.mime),bytes:file.data.length,key:hex(secret),digest:mediaDigest(data),albumId};secret.fill(0);
  await this.call('mediaBegin',{mediaId,requestId,targetUid:peer,targetDevices:devices.map(d=>d.deviceId),bytes:data.length,digest:media.digest,albumId});
  // Pedaços sobem 4 de cada vez (o servidor aceita em qualquer ordem).
  try{await parallel(Math.ceil(data.length/MEDIA_CHUNK),4,i=>this.call('mediaPut',{mediaId,index:i,chunk:encode64(data.slice(i*MEDIA_CHUNK,(i+1)*MEDIA_CHUNK))}));await this.call('mediaCommit',{mediaId});}
  catch(e){await this.call('mediaRemove',{mediaId}).catch(()=>{});throw e;}
  return media;
 }
 // Envio de arquivo: o upload roda fora da fila, então mensagens de texto continuam saindo enquanto ele sobe.
 async sendMedia(requestId:string,peer:string,file:{data:Uint8Array;name:string;mime:string},albumId:string|null=null){
  const devices=await this.exclusive(async()=>{
   const d=(await this.peerDevicesInternal(peer,requestId)).filter(x=>x.identity);
   if(!d.length)throw new Error('O contato ainda não abriu o FERV atualizado. Fotos e arquivos podem ser enviados depois que ele abrir; mensagens de texto já ficam na fila.');
   for(const x of d)await this.trust(peer,x);return d;
  });
  const media=await this.uploadMedia(requestId,peer,devices,file,albumId);
  return this.exclusive(()=>this.sendInternal(requestId,peer,media.name,media));
 }
 albumUpload(albumId:string,file:{data:Uint8Array;name:string;mime:string}){return this.exclusive(async()=>{
  const m=await this.uploadMedia(null,null,[],file,albumId);
  await this.storage.setMetadata('ferv.v3.album.'+albumId+'.'+m.mediaId,JSON.stringify(m));return m;
 });}
 albumItems(albumId:string){return this.exclusive(async()=>{
  const prefix='ferv.v3.album.'+albumId+'.',items:MediaPointer[]=[];
  if(!this.storage.listMetadataKeys)throw new Error('Catálogo local indisponível.');
  let after:string|undefined;
  for(;;){const keys=await this.storage.listMetadataKeys({prefix,limit:100,...(after?{after}:{})});for(const k of keys){const raw=await this.storage.getMetadata(k);if(raw){const p=JSON.parse(raw);if(validPointer(p)&&p.albumId===albumId)items.push(p);}}if(keys.length<100)break;after=keys[keys.length-1];}
  return items;
 });}
 directMedia(requestId:string,peer:string,file:{data:Uint8Array;name:string;mime:string}){return this.exclusive(async()=>{
  const devices=await this.peerDevicesInternal(peer,requestId);
  if(devices.length===1&&devices[0].identity)await this.trust(peer,devices[0]);
  if(devices.length!==1||!await this.verified(peer,devices[0]))throw new Error('P2P exige exatamente um aparelho ativo do contato.');
  const secret=await this.env.random(32),nonce=await this.env.random(24),mediaId=hex(await this.env.random(16));
  const data=sealMedia(file.data,secret,nonce,true);
  const media:MediaPointer={v:1,owner:this.uid,mediaId,name:cleanName(file.name),mime:mediaMime(file.mime),bytes:file.data.length,key:hex(secret),digest:mediaDigest(data),albumId:null,transport:'p2p'};
  secret.fill(0);
  await this.saveDirect(media,data);
  const row=await this.sendInternal(requestId,peer,media.name,media,devices[0].deviceId);return row;
 });}
 private async saveDirect(media:MediaPointer,data:Uint8Array){
  if(data.length!==media.bytes+40||mediaDigest(data)!==media.digest)throw Error('Transferência direta incompleta.');
  openMedia(data,media); // authenticate before persistence
  const root='ferv.v3.direct.'+media.owner+'.'+media.mediaId+'.';
  for(let i=0;i<Math.ceil(data.length/MEDIA_CHUNK);i++)await this.storage.setMetadata(root+i,encode64(data.slice(i*MEDIA_CHUNK,(i+1)*MEDIA_CHUNK)));
  await this.storage.setMetadata(root+'ready',String(data.length));
 }
 directData(media:MediaPointer){return this.exclusive(()=>this.directDataInternal(media));}
 private async directDataInternal(media:MediaPointer){
  if(!validPointer(media)||media.transport!=='p2p')throw Error('Mídia direta inválida.');
  const root='ferv.v3.direct.'+media.owner+'.'+media.mediaId+'.',length=Number(await this.storage.getMetadata(root+'ready'));
  if(length!==media.bytes+40)throw Error('Arquivo ainda não recebido. Inicie a transferência direta.');
  const data=new Uint8Array(length);for(let i=0;i<Math.ceil(length/MEDIA_CHUNK);i++){const c=await this.storage.getMetadata(root+i);if(!c)throw Error('Arquivo incompleto.');const b=decode64(c);if(b.length!==Math.min(MEDIA_CHUNK,length-i*MEDIA_CHUNK))throw Error('Arquivo incompleto.');data.set(b,i*MEDIA_CHUNK);}
  if(mediaDigest(data)!==media.digest)throw Error('Arquivo adulterado.');return data;
 }
 persistDirect(media:MediaPointer,data:Uint8Array){return this.exclusive(()=>this.saveDirect(media,data));}
 removeDirectLocal(media:MediaPointer){return this.exclusive(async()=>{if(!validPointer(media)||media.transport!=='p2p')throw Error('Arquivo inválido.');const root='ferv.v3.direct.'+media.owner+'.'+media.mediaId+'.';await this.storage.deleteMetadata(root+'ready');for(let i=0;i<Math.ceil((media.bytes+40)/MEDIA_CHUNK);i++)await this.storage.deleteMetadata(root+i);});}
 p2pOffer(requestId:string,peer:string,media:MediaPointer,offer:string){return this.exclusive(async()=>{
  if(media.owner!==this.uid||media.transport!=='p2p')throw Error('Transferência inválida.');
  const ds=await this.peerDevicesInternal(peer,requestId);if(ds.length===1&&ds[0].identity)await this.trust(peer,ds[0]);if(ds.length!==1||!await this.verified(peer,ds[0]))throw Error('Contato indisponível para P2P.');
  await this.call('p2pOffer',{mediaId:media.mediaId,requestId,targetUid:peer,targetDevice:ds[0].deviceId,offer});return ds[0].deviceId;
 });}
 p2pRead(media:MediaPointer){return this.exclusive(()=>this.call<{offer:string;answer:string|null;expiresAt:number;requestId:string;sourceDevice:string;targetDevice:string}>('p2pRead',{owner:media.owner,mediaId:media.mediaId}));}
 p2pAnswer(media:MediaPointer,answer:string){return this.exclusive(()=>this.call('p2pAnswer',{owner:media.owner,mediaId:media.mediaId,answer}));}
 p2pClose(media:MediaPointer){return this.exclusive(()=>this.call('p2pClose',{owner:media.owner,mediaId:media.mediaId}));}
 downloadMedia(media:MediaPointer){
  if(media.transport==='p2p')return this.exclusive(async()=>openMedia(await this.directDataInternal(media),media));
  return (async()=>{
  if(!validPointer(media))throw new Error('Arquivo inválido.');
  const info=await this.call<{bytes:number;chunks:number;digest:string}>('mediaInfo',{owner:media.owner,mediaId:media.mediaId});
  if(info.bytes!==media.bytes+40||info.digest!==media.digest||info.chunks!==Math.ceil(info.bytes/MEDIA_CHUNK))throw new Error('Arquivo incompleto.');
  const data=new Uint8Array(info.bytes);await parallel(info.chunks,6,async i=>{const r=await this.call<{chunk:string}>('mediaGet',{owner:media.owner,mediaId:media.mediaId,index:i});const b=decode64(r.chunk);if(b.length!==Math.min(MEDIA_CHUNK,info.bytes-i*MEDIA_CHUNK))throw new Error('Arquivo incompleto.');data.set(b,i*MEDIA_CHUNK);});
  if(mediaDigest(data)!==media.digest)throw new Error('Arquivo adulterado.');return openMedia(data,media);
 })();}
 removeMedia(media:MediaPointer){return this.exclusive(async()=>{if(media.owner!==this.uid)throw new Error('Arquivo não pertence a esta conta.');if(media.transport==='p2p')throw new Error('Cópia direta já recebida não pode ser removida remotamente.');await this.call('mediaRemove',{mediaId:media.mediaId});if(media.albumId)await this.storage.deleteMetadata('ferv.v3.album.'+media.albumId+'.'+media.mediaId);});}
 private async prepareCopies(row:LocalChatMessage,devices:RemoteDevice[],client:Client){
  if(!row.targetDevices||devices.length!==row.targetDevices.length||devices.some(d=>!row.targetDevices!.includes(d.deviceId)))throw new Error('Aparelhos mudaram. Confira os códigos antes de enviar uma nova mensagem.');
  for(const remote of devices){
   if(row.copies!.some(c=>c.targetDevice===remote.deviceId))continue;
   if(!await this.verified(row.to,remote))throw new Error('Contato não verificado.');
   const addr=address(remote.deviceId);
   if(!await client.hasSession(addr)){
    const {bundle}=await this.call<{bundle:PreKeyBundle}>('claimBundle',{targetUid:row.to,targetDevice:remote.deviceId,requestId:row.requestId});
    if(!sameIdentity(bundle.identity,remote.identity)||bundle.deviceId!==1)throw new Error('Identidade do bundle não confere.');
    await client.establishSession(addr,bundle);
   }
   const ciphertext=await client.encryptMessage(addr,JSON.stringify({v:3,id:row.id,requestId:row.requestId,from:this.uid,to:row.to,fromDevice:this.actor,toDevice:remote.deviceId,text:row.text,...(row.media?{media:row.media}:{}),...(row.reply?{reply:row.reply}:{})}));
   row.copies!.push({targetDevice:remote.deviceId,ciphertext,sent:false});await this.save(row);
  }
 }
 retry(requestId:string,id:string){return this.exclusive(async()=>{
  const row=await this.get(requestId,this.uid,id);if(!row||row.from!==this.uid||row.status!=='pending')throw new Error('Mensagem não está pendente.');
  return this.resend(row);
 });}
 private async deliver(row:LocalChatMessage){
  const active=(await this.peerDevicesInternal(row.to,row.requestId)).filter(d=>d.identity);
  // No silent partial fanout, no sending to newly unverified or revoked devices.
  if(!row.copies?.length||active.length!==row.copies.length||active.some(d=>!row.copies!.some(c=>c.targetDevice===d.deviceId)))throw new Error('Aparelhos mudaram ou envio interrompido. Reenvie como nova mensagem após conferir os aparelhos.');
  for(const d of active)if(!await this.verified(row.to,d))throw new Error('Contato não verificado.');
  for(const copy of row.copies){
   if(copy.sent)continue;
   await this.call('sendEnvelope',{targetUid:row.to,targetDevice:copy.targetDevice,requestId:row.requestId,messageId:row.id,ciphertext:copy.ciphertext});
   copy.sent=true;await this.save(row);
  }
  row.status='sent';delete row.copies;delete row.error;delete row.targetDevices;await this.save(row);
 }
 receive(requestId:string,peer:string){return this.exclusive(async()=>{
  const client=this.requireClient();
  // Servidor novo: envelopes inteiros numa ida (readInbox) e confirmação em lote (ackEnvelopes). Servidor antigo: fluxo antigo.
  let items:{messageId:string}[]=[];const inline=new Map<string,Incoming>();
  if(this.inboxV2!==false){
   try{const r=await this.call<{items:Incoming[]}>('readInbox',{requestId});for(const e of r.items)inline.set(e.messageId,e);items=r.items.map(e=>({messageId:e.messageId}));this.inboxV2=true;}
   catch(e){if(this.inboxV2===true||(e as {status?:number}).status!==400)throw e;this.inboxV2=false;}
  }
  if(this.inboxV2===false)items=(await this.call<{items:{messageId:string}[]}>('listInbox',{requestId})).items;
  // Device list is read after the inbox: every listed envelope came from a device registered before it was sent.
  let devices=await this.peerDevicesInternal(peer,requestId);const got:string[]=[];
  // Rede em paralelo: busca todos os envelopes de uma vez; a decifragem continua em ordem; confirmações saem juntas no fim.
  const ackIds:string[]=[],ack=(messageId:string)=>{ackIds.push(messageId);};
  const fetched=await Promise.all(items.map(async item=>{
   const prior=await this.get(requestId,peer,item.messageId);
   if(prior?.from===peer&&prior.requestId===requestId)return {item,e:null as Incoming|null};
   return {item,e:inline.get(item.messageId)??await this.call<Incoming>('readEnvelope',{messageId:item.messageId})};
  }));
  // Uma mensagem com problema não trava as outras: fica sem confirmação (volta na próxima) e o resto segue.
  let failure:unknown=null;
  for(const {item,e:read} of fetched){try{
   if(!read){await client.completeReceive(item.messageId);ack(item.messageId);continue;}
   const e=read;
   if(e.senderUid!==peer||e.requestId!==requestId||e.senderProtocolDevice!==1)throw new Error('Origem da mensagem inválida.');
   let remote=devices.find(d=>d.deviceId===e.senderDevice);
   if(!remote){devices=await this.peerDevicesInternal(peer,requestId,true);remote=devices.find(d=>d.deviceId===e.senderDevice);}
   // Revoked device: the envelope can never be processed. Drop it so it does not block the 100-item window or the inbox quota.
   if(!remote){ack(e.messageId);continue;}
   if(remote.identity)await this.trust(peer,remote);
   if(!await this.verified(peer,remote))continue;
   const outcome=await client.processIncomingEnvelope({id:e.messageId,senderUserId:address(e.senderDevice).userId,senderDeviceId:1,ciphertext:bytesToBase64(Uint8Array.from(e.ciphertext,c=>c.charCodeAt(0))),timestamp:e.createdAt,serverTimestamp:e.createdAt,messageType:'ciphertext'});
   if(outcome.kind!=='processed')throw new Error('Mensagem não processada: '+outcome.kind+('reason' in outcome?' ('+outcome.reason+')':''));
   const payload=JSON.parse(outcome.plaintext);
   // Confirmação de entrega (dois tiques): só marca mensagens minhas desta conversa enviadas para este contato.
   if(payload.v===3&&Array.isArray(payload.receipt)&&payload.id===e.messageId&&payload.requestId===requestId&&payload.from===peer&&payload.to===this.uid&&payload.fromDevice===e.senderDevice&&payload.toDevice===this.actor){
    for(const rid of payload.receipt.slice(0,200)){if(typeof rid!=='string'||!/^[a-f0-9]{32}$/.test(rid))continue;const own=await this.get(requestId,this.uid,rid);if(own&&own.to===peer&&own.status==='sent'){own.status='delivered';await this.save(own);}}
    await client.completeReceive(outcome.messageId);ack(e.messageId);continue;
   }
   if(payload.v!==3||payload.id!==e.messageId||payload.requestId!==requestId||payload.from!==peer||payload.to!==this.uid||payload.fromDevice!==e.senderDevice||payload.toDevice!==this.actor||typeof payload.text!=='string'||!payload.text.trim()||payload.text.length>MAX_TEXT||(payload.media!==undefined&&(!validPointer(payload.media)||payload.media.owner!==peer)))throw new Error('Contexto autenticado inválido.');
   // SDK keeps decrypted receive work atomically with the ratchet until
   // completeReceive. History must persist before acknowledgement.
   const reply=validReply(payload.reply);
   await this.save({id:e.messageId,requestId,from:peer,to:this.uid,text:payload.text,createdAt:e.createdAt,status:'received',...(payload.media?{media:payload.media}:{}),...(reply?{reply}:{})});
   if(payload.media?.albumId)await this.storage.setMetadata('ferv.v3.album.'+payload.media.albumId+'.'+payload.media.mediaId,JSON.stringify(payload.media));
   await client.completeReceive(outcome.messageId);ack(e.messageId);
   got.push(e.messageId);
  }catch(err){failure=failure??err;}}
  // Avisa o contato que as mensagens chegaram. Falha aqui nunca derruba o recebimento.
  const acks:Promise<unknown>[]=[];
  if(this.inboxV2)for(let x=0;x<ackIds.length;x+=50)acks.push(this.call('ackEnvelopes',{messageIds:ackIds.slice(x,x+50)}).catch(()=>{}));
  else for(const messageId of ackIds)acks.push(this.call('ackEnvelope',{messageId}).catch(()=>{}));
  await Promise.all([...acks,got.length?this.sendReceipt(requestId,peer,got).catch(()=>{}):null]);
  if(failure&&!got.length&&!ackIds.length)throw failure;
 });}
 private async sendReceipt(requestId:string,peer:string,ids:string[]){
  const client=this.requireClient(),devices=(await this.peerDevicesInternal(peer,requestId)).filter(d=>d.identity);
  for(const remote of devices){
   await this.trust(peer,remote);
   const addr=address(remote.deviceId);
   if(!await client.hasSession(addr)){
    const {bundle}=await this.call<{bundle:PreKeyBundle}>('claimBundle',{targetUid:peer,targetDevice:remote.deviceId,requestId});
    if(!sameIdentity(bundle.identity,remote.identity)||bundle.deviceId!==1)continue;
    await client.establishSession(addr,bundle);
   }
   const id=hex(await this.env.random(16));
   const ciphertext=await client.encryptMessage(addr,JSON.stringify({v:3,id,requestId,from:this.uid,to:peer,fromDevice:this.actor,toDevice:remote.deviceId,text:'',receipt:ids}));
   // silent: sem notificação para o contato. Só com servidor novo (o antigo recusaria o campo).
   await this.call('sendEnvelope',{targetUid:peer,targetDevice:remote.deviceId,requestId,messageId:id,ciphertext,...(this.inboxV2?{silent:true}:{})});
  }
 }
 async close(){if(this.closed)return;this.closed=true;await this.queue.catch(()=>{});try{await this.client?.stop();}finally{await this.storage.close();}}
}
