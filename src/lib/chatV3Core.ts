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
// Índices locais (todos dentro do mesmo banco cifrado):
// - idx: mensagens da conversa em ordem da mais nova para a mais antiga (tempo invertido), para paginar o histórico;
// - pending: fila de envio (sobrevive a fechar o app), em ordem de criação;
// - ctl: avisos de controle ainda não entregues (reação, foto única aberta);
// - rm: arquivos cifrados (foto única já aberta) que ainda precisam sair do servidor; só saem da fila com a confirmação;
// - react: reações de cada mensagem, separadas da linha da mensagem para não brigar com o reenvio.
const T13=9999999999999;
const pad13=(n:number)=>String(Math.max(0,Math.min(T13,Math.floor(n)))).padStart(13,'0');
const enc=encodeURIComponent;
const idxPrefix=(requestId:string)=>'ferv.v3.idx.'+enc(requestId)+'.';
const idxKey=(m:{requestId:string;from:string;id:string;createdAt:number})=>idxPrefix(m.requestId)+pad13(T13-m.createdAt)+'.'+m.from+'.'+m.id;
const idxReady=(requestId:string)=>'ferv.v3.idxready.'+enc(requestId);
const PENDING='ferv.v3.pending.',PENDING_READY='ferv.v3.pendingready';
const pendingKey=(m:{requestId:string;id:string;createdAt:number})=>PENDING+enc(m.requestId)+'.'+pad13(m.createdAt)+'.'+m.id;
const CONTROL='ferv.v3.ctl.',CONTROL_TTL=7*86400000;
const REMOVE='ferv.v3.rm.';
const reactKey=(requestId:string,from:string,id:string)=>'ferv.v3.react.'+enc(requestId)+'.'+from+'.'+id;
const HEX32=/^[a-f0-9]{32}$/;
export const HISTORY_PAGE=50;
// Mesmas 6 reações do protótipo aprovado (segurar a mensagem).
export const REACTIONS=['👍','❤️','😂','😮','😢','🙏'] as const;
// APK antigo não conhece "foto única": recebe só este texto (sem a foto) e continua funcionando.
export const ONCE_FALLBACK='📷 Foto de visualização única. Atualize o FERV para ver.';
export type Reactions={[uid:string]:string};
export type ReactionTarget={id:string;from:string};
export function validReaction(x:unknown):{id:string;from:string;emoji:string}|undefined{
 const r=x as {id:string;from:string;emoji:string};
 return r&&typeof r==='object'&&typeof r.id==='string'&&HEX32.test(r.id)&&typeof r.from==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(r.from)&&typeof r.emoji==='string'&&(r.emoji===''||(REACTIONS as readonly string[]).includes(r.emoji))?{id:r.id,from:r.from,emoji:r.emoji}:undefined;
}
// Foto única: só imagem, pelo servidor (não P2P) e fora de álbum.
const validOnce=(p:unknown,owner:string):p is MediaPointer=>validPointer(p)&&p.owner===owner&&p.mime.startsWith('image/')&&p.transport===undefined&&p.albumId===null;
// Divide uma chave "<prefixo><conversa>.<13 dígitos>.<resto>" de trás para frente (a conversa pode conter pontos).
function splitTail(name:string,base:string,parts:number){
 if(!name.startsWith(base))return null;const rest=name.slice(base.length).split('.');
 if(rest.length<parts)return null;const tail=rest.splice(rest.length-parts,parts);return [rest.join('.'),...tail];
}
type Copy={targetDevice:string;ciphertext:Ciphertext;sent:boolean};
export type LocalChatMessage={id:string;requestId:string;from:string;to:string;text:string;createdAt:number;status:'pending'|'sent'|'delivered'|'received';copies?:Copy[];targetDevices?:string[];error?:string;waiting?:boolean;media?:MediaPointer;reply?:Reply;once?:boolean;opened?:boolean;reactions?:Reactions};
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
 // Chaves de índice já gravadas nesta sessão (evita regravar a cada atualização da mesma mensagem).
 private indexedRows=new Set<string>();
 private indexed=new Set<string>();
 private pendingMigrated=false;
 private reactLock:Promise<unknown>=Promise.resolve();
 private opening=new Set<string>();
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
 private async save(m:LocalChatMessage){
  const {reactions:_r,...row}=m;
  await this.storage.setMetadata(key(m.requestId,m.from,m.id),JSON.stringify(row));
  const ik=idxKey(m);if(!this.indexedRows.has(ik)){await this.storage.setMetadata(ik,'1');this.indexedRows.add(ik);}
  // Fila de envio persistida: entra ao gravar pendente e sai quando o servidor aceitou.
  if(m.from===this.uid){if(m.status==='pending')await this.storage.setMetadata(pendingKey(m),'1');else await this.storage.deleteMetadata(pendingKey(m));}
 }
 private list(){if(!this.storage.listMetadataKeys)throw new Error('Armazenamento de histórico indisponível.');return this.storage.listMetadataKeys.bind(this.storage);}
 // Percorre todas as chaves de um prefixo, 100 por vez.
 private async *keys(base:string){
  const list=this.list();let after:string|undefined;
  for(;;){const names=await list({prefix:base,...(after?{after}:{}),limit:100});yield* names;if(names.length<100)return;after=names[names.length-1];}
 }
 // Conversas gravadas antes do índice: monta o índice uma única vez.
 private async ensureIndex(requestId:string){
  if(this.indexed.has(requestId))return;
  if(await this.storage.getMetadata(idxReady(requestId))!=='1'){
   for await(const name of this.keys(prefix(requestId))){const raw=await this.storage.getMetadata(name);if(!raw)continue;const row=JSON.parse(raw) as LocalChatMessage;if(row.requestId!==requestId)continue;const ik=idxKey(row);await this.storage.setMetadata(ik,'1');this.indexedRows.add(ik);}
   await this.storage.setMetadata(idxReady(requestId),'1');
  }
  this.indexed.add(requestId);
 }
 // Mensagens pendentes gravadas antes da fila persistida: entram na fila uma única vez.
 private async migratePending(){
  if(this.pendingMigrated)return;
  if(await this.storage.getMetadata(PENDING_READY)!=='1'){
   for await(const name of this.keys('ferv.v3.message.')){const raw=await this.storage.getMetadata(name);if(!raw)continue;const row=JSON.parse(raw) as LocalChatMessage;if(row.from===this.uid&&row.status==='pending')await this.storage.setMetadata(pendingKey(row),'1');}
   await this.storage.setMetadata(PENDING_READY,'1');
  }
  this.pendingMigrated=true;
 }
 private async reactionsOf(requestId:string,from:string,id:string){const raw=await this.storage.getMetadata(reactKey(requestId,from,id));if(!raw)return undefined;try{const m=JSON.parse(raw) as Reactions;return m&&typeof m==='object'&&Object.keys(m).length?m:undefined;}catch{return undefined;}}
 private setReaction(requestId:string,from:string,id:string,who:string,emoji:string){
  const run=this.reactLock.then(async()=>{
   const k=reactKey(requestId,from,id),map:Reactions=(await this.reactionsOf(requestId,from,id))??{};
   if(emoji)map[who]=emoji;else delete map[who];
   if(Object.keys(map).length)await this.storage.setMetadata(k,JSON.stringify(map));else await this.storage.deleteMetadata(k);
  });
  this.reactLock=run.catch(()=>{});return run;
 }
 private async get(requestId:string,from:string,id:string){const raw=await this.storage.getMetadata(key(requestId,from,id));return raw?JSON.parse(raw) as LocalChatMessage:null;}
 // Leitura local: não espera a fila de rede, então a conversa abre e atualiza na hora.
 // Paginado pelo índice: só as "limit" mais novas (em ordem cronológica) e se há mais antigas.
 async historyPage(requestId:string,limit:number=HISTORY_PAGE):Promise<{rows:LocalChatMessage[];more:boolean}>{
  if(this.closed)throw new Error('Chat fechado.');
  this.list();await this.ensureIndex(requestId);
  const base=idxPrefix(requestId),want=limit+1,found:{from:string;id:string}[]=[];
  for await(const name of this.keys(base)){
   const parts=splitTail(name,base,3);if(!parts||parts[0]!==''||!/^\d{13}$/.test(parts[1]))continue;
   found.push({from:parts[2],id:parts[3]});if(found.length>=want)break;
  }
  const more=found.length>limit;
  const rows=(await Promise.all(found.slice(0,limit).map(async f=>{
   const raw=await this.storage.getMetadata(key(requestId,f.from,f.id));if(!raw)return null;
   const row=JSON.parse(raw) as LocalChatMessage;if(row.requestId!==requestId)return null;
   const reactions=await this.reactionsOf(requestId,row.from,row.id);return reactions?{...row,reactions}:row;
  }))).filter((r):r is LocalChatMessage=>!!r);
  return {rows:rows.sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id)),more};
 }
 history(requestId:string){return this.historyPage(requestId,Number.MAX_SAFE_INTEGER-1).then(p=>p.rows);}
 // Igual WhatsApp: a mensagem é gravada no banco cifrado (com a fila de envio) antes de voltar para a tela.
 // Se o app fechar logo depois, ela continua pendente e sai sozinha na próxima abertura (flushPending).
 async send(requestId:string,peer:string,text:string,reply?:Reply){
  if(this.closed)throw new Error('Chat fechado.');
  this.env.assertSession();
  const body=text.trim();if(!body||body.length>MAX_TEXT)throw new Error('Mensagem inválida.');
  const id=hex(await this.env.random(16)),row:LocalChatMessage={id,requestId,from:this.uid,to:peer,text:body,createdAt:Date.now(),status:'pending',copies:[],targetDevices:[],...(reply?{reply}:{})};
  await this.save(row);
  // Relê do banco: se a fila já entregou esta mensagem (flushPending), não envia de novo.
  // Aparelho ainda não ativado (app acabando de abrir): fica na fila sem erro e sai no próximo flushPending.
  void this.exclusive(async()=>{if(!this.actor)return row;const cur=await this.get(requestId,this.uid,id);if(!cur||cur.status!=='pending')return cur;return this.resend(cur);}).catch(()=>{});
  return row;
 }
 // Resolve quando tudo que já está na fila de rede terminou.
 settled(){return this.exclusive(async()=>{}).catch(()=>{});}
 private async sendInternal(requestId:string,peer:string,text:string,media?:MediaPointer,expectedDevice?:string,once=false){
  const client=this.requireClient(),body=text.trim();if(!body||body.length>MAX_TEXT)throw new Error('Mensagem inválida.');
  const all=await this.peerDevicesInternal(peer,requestId),devices=all.filter(d=>d.identity);
  if(expectedDevice&&(devices.length!==1||devices[0].deviceId!==expectedDevice))throw new Error('Aparelhos mudaram; transferência direta cancelada.');
  const id=hex(await this.env.random(16)),row:LocalChatMessage={id,requestId,from:this.uid,to:peer,text:body,createdAt:Date.now(),status:'pending',copies:[],targetDevices:devices.map(d=>d.deviceId),...(media?{media}:{}),...(once?{once:true}:{})};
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
 // Entrega todas as mensagens pendentes desta conversa (ou de todas, sem requestId), na ordem em que foram escritas,
 // e depois os avisos de controle (reações, foto aberta) que ainda não saíram.
 flushPending(requestId?:string){return this.exclusive(async()=>{
  if(!this.client||!this.storage.listMetadataKeys)return 0;
  await this.migratePending();
  const base=requestId?PENDING+enc(requestId)+'.':PENDING;let sent=0;
  for await(const name of this.keys(base)){
   const parts=splitTail(name,PENDING,2);if(!parts)continue;
   let rid:string;try{rid=decodeURIComponent(parts[0]);}catch{continue;}
   if(requestId&&rid!==requestId)continue;
   const row=await this.get(rid,this.uid,parts[2]);
   if(!row||row.from!==this.uid||row.status!=='pending'){await this.storage.deleteMetadata(name);continue;}
   const r=await this.resend(row);if(r.status==='sent')sent++;
  }
  await this.flushControls(requestId);
  await this.flushRemovals();
  return sent;
 });}
 // Avisos de controle viajam cifrados como um recibo vazio ("receipt":[]): APKs antigos confirmam e ignoram.
 private async queueControl(requestId:string,peer:string,body:{[key:string]:Json}){
  const name=CONTROL+enc(requestId)+'.'+pad13(Date.now())+'.'+hex(await this.env.random(8));
  await this.storage.setMetadata(name,JSON.stringify({requestId,peer,at:Date.now(),body}));
  void this.exclusive(()=>this.flushControls(requestId)).catch(()=>{});
 }
 // Remove do servidor um arquivo da fila; só tira da fila quando o servidor confirmou (ou depois de 7 dias, quando já expirou lá).
 private async removeQueued(mediaId:string){
  const name=REMOVE+mediaId,raw=await this.storage.getMetadata(name);if(!raw)return false;
  let at=0;try{at=Number(JSON.parse(raw).at)||0;}catch{/* registro velho: tenta remover mesmo assim */}
  try{const r=await this.call<{removed?:boolean}>('mediaRemove',{mediaId});if(r&&r.removed===false)throw Error('Remoção não confirmada.');await this.storage.deleteMetadata(name);return true;}
  catch{if(Date.now()-at>CONTROL_TTL)await this.storage.deleteMetadata(name);return false;}
 }
 private async flushRemovals(){
  if(!this.client||!this.actor)return;
  for await(const name of this.keys(REMOVE)){const id=name.slice(REMOVE.length);if(HEX32.test(id))await this.removeQueued(id);else await this.storage.deleteMetadata(name);}
 }
 private async flushControls(requestId?:string){
  if(!this.client||!this.actor)return;
  const base=requestId?CONTROL+enc(requestId)+'.':CONTROL;
  for await(const name of this.keys(base)){
   const raw=await this.storage.getMetadata(name);if(!raw){continue;}
   let c:{requestId:string;peer:string;at:number;body:{[key:string]:Json}};
   try{c=JSON.parse(raw);}catch{await this.storage.deleteMetadata(name);continue;}
   if(requestId&&c.requestId!==requestId)continue;
   if(!c.body||typeof c.peer!=='string'||Date.now()-c.at>CONTROL_TTL){await this.storage.deleteMetadata(name);continue;}
   try{await this.sendControl(c.requestId,c.peer,c.body);await this.storage.deleteMetadata(name);}catch{/* fica na fila para a próxima */}
  }
 }
 // Reação (como no protótipo: segurar a mensagem). Vale na hora neste aparelho; o contato recebe cifrado.
 // emoji vazio remove a reação.
 async react(requestId:string,peer:string,target:ReactionTarget,emoji:string){
  if(this.closed)throw new Error('Chat fechado.');
  this.env.assertSession();
  const r=validReaction({...target,emoji});if(!r)throw new Error('Reação inválida.');
  if(r.from!==this.uid&&r.from!==peer)throw new Error('Mensagem de outra conversa.');
  const row=await this.get(requestId,r.from,r.id);if(!row||row.requestId!==requestId)throw new Error('Mensagem não encontrada.');
  await this.setReaction(requestId,r.from,r.id,this.uid,r.emoji);
  await this.queueControl(requestId,peer,{receipt:[],reaction:r});
 }
 // Foto única recebida: baixa uma vez, marca como aberta e apaga o ponteiro (sem a chave não há como abrir de novo).
 // Avisa quem mandou, que então tira o arquivo cifrado do servidor.
 async openOnce(requestId:string,from:string,id:string){
  if(this.closed)throw new Error('Chat fechado.');
  const k=key(requestId,from,id);if(this.opening.has(k))throw new Error('Foto já está abrindo.');
  this.opening.add(k);
  try{
   const row=await this.get(requestId,from,id);
   if(!row||!row.once||row.from===this.uid||row.requestId!==requestId)throw new Error('Foto indisponível.');
   if(row.opened||!row.media)throw new Error('Foto já aberta.');
   const media=row.media,data=await this.downloadMedia(media);
   row.opened=true;delete row.media;await this.save(row);
   await this.queueControl(requestId,row.from,{receipt:[],opened:{id}});
   return {data,name:media.name,mime:media.mime};
  }finally{this.opening.delete(k);}
 }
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
 async sendMedia(requestId:string,peer:string,file:{data:Uint8Array;name:string;mime:string},albumId:string|null=null,once=false){
  if(once&&(albumId||!mediaMime(file.mime).startsWith('image/')))throw new Error('Visualização única é só para fotos.');
  const devices=await this.exclusive(async()=>{
   const d=(await this.peerDevicesInternal(peer,requestId)).filter(x=>x.identity);
   if(!d.length)throw new Error('O contato ainda não abriu o FERV atualizado. Fotos e arquivos podem ser enviados depois que ele abrir; mensagens de texto já ficam na fila.');
   for(const x of d)await this.trust(peer,x);return d;
  });
  const media=await this.uploadMedia(requestId,peer,devices,file,albumId);
  return this.exclusive(()=>this.sendInternal(requestId,peer,once?'Foto':media.name,media,undefined,once));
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
   const ciphertext=await client.encryptMessage(addr,JSON.stringify({v:3,id:row.id,requestId:row.requestId,from:this.uid,to:row.to,fromDevice:this.actor,toDevice:remote.deviceId,...(row.once&&row.media?{text:ONCE_FALLBACK,once:row.media}:{text:row.text,...(row.media?{media:row.media}:{})}),...(row.reply?{reply:row.reply}:{})}));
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
   let payload:any;try{payload=JSON.parse(outcome.plaintext);}catch{payload=null;}
   const context=!!payload&&typeof payload==='object'&&payload.v===3&&payload.id===e.messageId&&payload.requestId===requestId&&payload.from===peer&&payload.to===this.uid&&payload.fromDevice===e.senderDevice&&payload.toDevice===this.actor;
   // Confirmação de entrega (dois tiques): só marca mensagens minhas desta conversa enviadas para este contato.
   // O mesmo formato leva os avisos de controle (reação, foto única aberta); campos desconhecidos são ignorados.
   if(context&&Array.isArray(payload.receipt)){
    for(const rid of payload.receipt.slice(0,200)){if(typeof rid!=='string'||!HEX32.test(rid))continue;const own=await this.get(requestId,this.uid,rid);if(own&&own.to===peer&&own.status==='sent'){own.status='delivered';await this.save(own);}}
    const reaction=validReaction(payload.reaction);
    if(reaction&&(reaction.from===this.uid||reaction.from===peer)&&await this.get(requestId,reaction.from,reaction.id))await this.setReaction(requestId,reaction.from,reaction.id,peer,reaction.emoji);
    const opened=payload.opened&&typeof payload.opened==='object'&&typeof payload.opened.id==='string'&&HEX32.test(payload.opened.id)?payload.opened.id as string:null;
    if(opened){const own=await this.get(requestId,this.uid,opened);if(own&&own.once&&own.to===peer&&!own.opened){
     // Primeiro a fila persistente de remoção, depois some o ponteiro: se a rede falhar, a remoção sai na próxima sincronização.
     const media=own.media;if(media&&media.transport!=='p2p')await this.storage.setMetadata(REMOVE+media.mediaId,JSON.stringify({mediaId:media.mediaId,at:Date.now()}));
     own.opened=true;delete own.media;await this.save(own);if(media)await this.removeQueued(media.mediaId);}}
    await client.completeReceive(outcome.messageId);ack(e.messageId);continue;
   }
   if(!context)throw new Error('Contexto autenticado inválido.');
   // Corpo desconhecido ou inválido (versão mais nova do app, por exemplo): confirma e ignora, sem travar a fila.
   const once=payload.once===undefined?undefined:validOnce(payload.once,peer)?payload.once as MediaPointer:null;
   if(typeof payload.text!=='string'||!payload.text.trim()||payload.text.length>MAX_TEXT||once===null||(payload.media!==undefined&&(!validPointer(payload.media)||payload.media.owner!==peer))){await client.completeReceive(outcome.messageId);ack(e.messageId);continue;}
   // SDK keeps decrypted receive work atomically with the ratchet until
   // completeReceive. History must persist before acknowledgement.
   const reply=validReply(payload.reply);
   await this.save({id:e.messageId,requestId,from:peer,to:this.uid,text:once?'Foto':payload.text,createdAt:e.createdAt,status:'received',...(once?{media:once,once:true}:payload.media?{media:payload.media}:{}),...(reply?{reply}:{})});
   if(!once&&payload.media?.albumId)await this.storage.setMetadata('ferv.v3.album.'+payload.media.albumId+'.'+payload.media.mediaId,JSON.stringify(payload.media));
   await client.completeReceive(outcome.messageId);ack(e.messageId);
   got.push(e.messageId);
  }catch(err){failure=failure??err;}}
  // Avisa o contato que as mensagens chegaram. Falha aqui nunca derruba o recebimento.
  const acks:Promise<unknown>[]=[];
  if(this.inboxV2)for(let x=0;x<ackIds.length;x+=50)acks.push(this.call('ackEnvelopes',{messageIds:ackIds.slice(x,x+50)}).catch(()=>{}));
  else for(const messageId of ackIds)acks.push(this.call('ackEnvelope',{messageId}).catch(()=>{}));
  await Promise.all([...acks,got.length?this.sendControl(requestId,peer,{receipt:got}).catch(()=>{}):null]);
  if(failure&&!got.length&&!ackIds.length)throw failure;
 });}
 // Recibo e avisos de controle: cifrados para cada aparelho ativo do contato, sem notificação.
 private async sendControl(requestId:string,peer:string,extra:{[key:string]:Json}){
  const client=this.requireClient(),devices=(await this.peerDevicesInternal(peer,requestId)).filter(d=>d.identity);
  if(!devices.length)throw new Error('Contato sem aparelho pronto.');
  for(const remote of devices){
   await this.trust(peer,remote);
   const addr=address(remote.deviceId);
   if(!await client.hasSession(addr)){
    const {bundle}=await this.call<{bundle:PreKeyBundle}>('claimBundle',{targetUid:peer,targetDevice:remote.deviceId,requestId});
    if(!sameIdentity(bundle.identity,remote.identity)||bundle.deviceId!==1)continue;
    await client.establishSession(addr,bundle);
   }
   const id=hex(await this.env.random(16));
   const ciphertext=await client.encryptMessage(addr,JSON.stringify({v:3,id,requestId,from:this.uid,to:peer,fromDevice:this.actor,toDevice:remote.deviceId,text:'',receipt:[],...extra}));
   // silent: sem notificação para o contato. Só com servidor novo (o antigo recusaria o campo).
   await this.call('sendEnvelope',{targetUid:peer,targetDevice:remote.deviceId,requestId,messageId:id,ciphertext,...(this.inboxV2?{silent:true}:{})});
  }
 }
 async close(){if(this.closed)return;this.closed=true;await this.queue.catch(()=>{});try{await this.client?.stop();}finally{await this.storage.close();}}
}
