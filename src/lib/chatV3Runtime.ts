import {createSignalProtocolClient,ProtocolAddress,type Ciphertext,type PreKeyBundle} from '@open-e2ee/signal-protocol-sdk';
import {createCompositeIdentityV1,generateIdentityKeyPair,generateEcSignedPreKey,generateEcOneTimePreKeys,generateKyberLastResortPreKey,generateKemOneTimePreKeys} from '@open-e2ee/signal-protocol-sdk/keys';
import {base64ToBytes} from '@open-e2ee/signal-protocol-sdk/encoding';
import * as Crypto from 'expo-crypto';
import {Platform} from 'react-native';
import {auth} from './firebase';
import {openV3Store} from './chatV3Store';
import {chatV3Url} from './chatV3Enabled';
import {createChatV3Transport,canonical,type Json,type RemoteDevice} from './chatV3Transport';
import {hex} from './chatCrypto';
const hash=(s:string)=>Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,s);
const address=(id:string)=>ProtocolAddress.create('ferv-'+id,1);
const key=(id:string)=>'ferv.v3.message.'+id;
const pinKey=(uid:string,id:string)=>'ferv.v3.pin.'+uid+'.'+id;
const sameIdentity=(a:unknown,b:unknown)=>canonical(a as Json)===canonical(b as Json);
const MAX_TEXT=2000,ROTATION=2*86400000;
type Copy={targetDevice:string;ciphertext:Ciphertext;sent:boolean};
export type LocalChatMessage={id:string;requestId:string;from:string;to:string;text:string;createdAt:number;status:'pending'|'sent'|'received';copies?:Copy[]};
type Resolve={deviceId:string|null;registered:boolean;revoked:boolean};
type Incoming={senderUid:string;senderDevice:string;senderProtocolDevice:number;requestId:string;messageId:string;ciphertext:string;createdAt:number};
type Store=Awaited<ReturnType<typeof openV3Store>>;
type Client=Awaited<ReturnType<typeof createSignalProtocolClient>>;
type Transport=ReturnType<typeof createChatV3Transport>;
function prepareRandom(){
 // Expo native CSPRNG, never Math.random. Web already requires secure context.
 if(Platform.OS!=='web'&&typeof globalThis.crypto?.getRandomValues!=='function'){
  if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:{}});
  Object.defineProperty(globalThis.crypto,'getRandomValues',{value:Crypto.getRandomValues});
 }
 if(typeof globalThis.crypto?.getRandomValues!=='function')throw new Error('Fonte de aleatoriedade segura indisponível.');
}
function publicSigned(k:{keyId:number;publicKey:string;signature:string}){return {keyId:k.keyId,publicKey:k.publicKey,signature:k.signature};}
function assertSession(uid:string){if(auth().currentUser?.uid!==uid)throw new Error('Sessão alterada.');}
export class ChatV3Runtime{
 private client:Client|null=null;
 private actor:string|null=null;
 private queue:Promise<unknown>=Promise.resolve();
 private closed=false;
 constructor(private readonly uid:string,private readonly storage:Store,private readonly transport:Transport){}
 get publicKey(){return this.transport.publicKey;}
 get deviceId(){return this.actor;}
 private exclusive<T>(fn:()=>Promise<T>):Promise<T>{
  const next=this.queue.then(()=>{if(this.closed)throw new Error('Chat fechado.');assertSession(this.uid);return fn();});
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
 requestLink(){return this.exclusive(()=>this.transport.call('requestLink',null,{signingPublicKey:this.publicKey}));}
 listLinks(){return this.exclusive(()=>this.call<{links:{signingPublicKey:string;expiresAt:number}[]}>('listLinks',{}));}
 approveLink(signingPublicKey:string){return this.exclusive(()=>this.call('approveLink',{signingPublicKey}));}
 listOwnDevices(){return this.exclusive(()=>this.call<{devices:RemoteDevice[]}>('listOwnDevices',{}));}
 revoke(target:string){return this.exclusive(()=>this.call('revoke',{target}));}
 peerDevices(peer:string,requestId:string){return this.exclusive(()=>this.peerDevicesInternal(peer,requestId));}
 private async peerDevicesInternal(peer:string,requestId:string){return (await this.call<{devices:RemoteDevice[]}>('listPeerDevices',{targetUid:peer,requestId})).devices;}
 async safetyCode(peer:string,remote:RemoteDevice,requestId:string){
  if(!remote.identity||!this.actor)throw new Error('Chave do contato indisponível.');
  const own=await this.storage.getIdentityKey();if(!own)throw new Error('Chave local indisponível.');
  const pair=[canonical([this.uid,this.actor,createCompositeIdentityV1(own)] as unknown as Json),canonical([peer,remote.deviceId,remote.identity] as unknown as Json)].sort();
  return (await hash(canonical(['FERV-V3-safety',requestId,...pair]))).slice(0,32).match(/.{4}/g)!.join(' ');
 }
 async verified(peer:string,remote:RemoteDevice){
  if(!remote.identity)return false;const stored=await this.storage.getMetadata(pinKey(peer,remote.deviceId));
  if(stored&&!sameIdentity(JSON.parse(stored),remote.identity))throw new Error('Chave do contato mudou. Envio bloqueado.');
  return !!stored;
 }
 verify(peer:string,remote:RemoteDevice){return this.exclusive(async()=>{
  if(!remote.identity)throw new Error('Contato sem identidade.');
  await this.verified(peer,remote);await this.storage.setMetadata(pinKey(peer,remote.deviceId),JSON.stringify(remote.identity));
 });}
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
 private async save(m:LocalChatMessage){await this.storage.setMetadata(key(m.id),JSON.stringify(m));}
 private async get(id:string){const raw=await this.storage.getMetadata(key(id));return raw?JSON.parse(raw) as LocalChatMessage:null;}
 history(requestId:string){return this.exclusive(async()=>{
  if(!this.storage.listMetadataKeys)throw new Error('Armazenamento de histórico indisponível.');
  const result:LocalChatMessage[]=[];let after:string|undefined;
  for(;;){const names=await this.storage.listMetadataKeys({prefix:'ferv.v3.message.',...(after?{after}:{}),limit:100});
   for(const name of names){const raw=await this.storage.getMetadata(name);if(raw){const row=JSON.parse(raw) as LocalChatMessage;if(row.requestId===requestId)result.push(row);}}
   if(names.length<100)break;after=names[names.length-1];
  }
  return result.sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id));
 });}
 send(requestId:string,peer:string,text:string){return this.exclusive(async()=>{
  const client=this.requireClient(),body=text.trim();if(!body||body.length>MAX_TEXT)throw new Error('Mensagem inválida.');
  const devices=await this.peerDevicesInternal(peer,requestId);
  if(!devices.length||devices.some(d=>!d.identity))throw new Error('O contato ainda não ativou todos os aparelhos.');
  for(const d of devices)if(!await this.verified(peer,d))throw new Error('Verifique todos os aparelhos do contato.');
  const id=hex(await Crypto.getRandomBytesAsync(16)),row:LocalChatMessage={id,requestId,from:this.uid,to:peer,text:body,createdAt:Date.now(),status:'pending',copies:[]};
  // Persist the draft before advancing any ratchet. Ciphertext is persisted
  // before network send; retry uses exactly the same ciphertext and ID.
  await this.save(row);
  for(const remote of devices){
   const addr=address(remote.deviceId);
   if(!await client.hasSession(addr)){
    const {bundle}=await this.call<{bundle:PreKeyBundle}>('claimBundle',{targetUid:peer,targetDevice:remote.deviceId,requestId});
    if(!sameIdentity(bundle.identity,remote.identity)||bundle.deviceId!==1)throw new Error('Identidade do bundle não confere.');
    await client.establishSession(addr,bundle);
   }
   const ciphertext=await client.encryptMessage(addr,JSON.stringify({v:3,id,requestId,from:this.uid,to:peer,fromDevice:this.actor,toDevice:remote.deviceId,text:body}));
   row.copies!.push({targetDevice:remote.deviceId,ciphertext,sent:false});await this.save(row);
  }
  await this.deliver(row);return row;
 });}
 retry(id:string){return this.exclusive(async()=>{const row=await this.get(id);if(!row||row.from!==this.uid||row.status!=='pending')throw new Error('Mensagem não está pendente.');await this.deliver(row);return row;});}
 private async deliver(row:LocalChatMessage){
  const active=await this.peerDevicesInternal(row.to,row.requestId);
  // No silent partial fanout, no sending to newly unverified or revoked devices.
  if(!row.copies?.length||active.length!==row.copies.length||active.some(d=>!row.copies!.some(c=>c.targetDevice===d.deviceId)))throw new Error('Aparelhos mudaram ou envio interrompido. Reenvie como nova mensagem após conferir os aparelhos.');
  for(const d of active)if(!await this.verified(row.to,d))throw new Error('Contato não verificado.');
  for(const copy of row.copies){
   if(copy.sent)continue;
   await this.call('sendEnvelope',{targetUid:row.to,targetDevice:copy.targetDevice,requestId:row.requestId,messageId:row.id,ciphertext:copy.ciphertext});
   copy.sent=true;await this.save(row);
  }
  row.status='sent';delete row.copies;await this.save(row);
 }
 receive(requestId:string,peer:string){return this.exclusive(async()=>{
  const client=this.requireClient(),devices=await this.peerDevicesInternal(peer,requestId);
  const {items}=await this.call<{items:{messageId:string}[]}>('listInbox',{requestId});
  for(const item of items){
   const prior=await this.get(item.messageId);
   if(prior?.from===peer&&prior.requestId===requestId){await client.completeReceive(item.messageId);await this.call('ackEnvelope',{messageId:item.messageId});continue;}
   const e=await this.call<Incoming>('readEnvelope',{messageId:item.messageId});
   if(e.senderUid!==peer||e.requestId!==requestId||e.senderProtocolDevice!==1)throw new Error('Origem da mensagem inválida.');
   const remote=devices.find(d=>d.deviceId===e.senderDevice);
   if(!remote||!await this.verified(peer,remote))continue;
   const outcome=await client.processIncomingEnvelope({id:e.messageId,senderUserId:address(e.senderDevice).userId,senderDeviceId:1,ciphertext:e.ciphertext,timestamp:e.createdAt,serverTimestamp:e.createdAt,messageType:'ciphertext'});
   if(outcome.kind!=='processed')continue;
   const payload=JSON.parse(outcome.plaintext);
   if(payload.v!==3||payload.id!==e.messageId||payload.requestId!==requestId||payload.from!==peer||payload.to!==this.uid||payload.fromDevice!==e.senderDevice||payload.toDevice!==this.actor||typeof payload.text!=='string'||!payload.text.trim()||payload.text.length>MAX_TEXT)throw new Error('Contexto autenticado inválido.');
   // SDK keeps decrypted receive work atomically with the ratchet until
   // completeReceive. History must persist before acknowledgement.
   await this.save({id:e.messageId,requestId,from:peer,to:this.uid,text:payload.text,createdAt:e.createdAt,status:'received'});
   await client.completeReceive(outcome.messageId);await this.call('ackEnvelope',{messageId:e.messageId});
  }
 });}
 async close(){if(this.closed)return;this.closed=true;await this.queue.catch(()=>{});try{await this.client?.stop();}finally{await this.storage.close();}}
}
export async function openChatV3(uid:string){
 assertSession(uid);prepareRandom();const storage=await openV3Store(uid);
 try{
  let identity=await storage.getIdentityKey();if(!identity){identity=await generateIdentityKeyPair();await storage.storeIdentityKey(identity);await storage.setLocalRegistrationId(identity.registrationId);}
  const seed=base64ToBytes(identity.signingKey.privateKey);if(seed.length!==32)throw new Error('Chave de assinatura inválida.');
  const transport=createChatV3Transport({url:chatV3Url,uid,seed,hash,getToken:async()=>{assertSession(uid);return auth().currentUser!.getIdToken();}});
  seed.fill(0);
  return new ChatV3Runtime(uid,storage,transport);
 }catch(e){await storage.close();throw e;}
}
