import nacl from 'tweetnacl';
import {hex} from './chatCrypto';
export type Json=string|number|boolean|null|Json[]|{[key:string]:Json};
export type Challenge={id:string;uid:string;actor:string|null;operation:string;payloadHash:string;expiresAt:number};
export type RemoteDevice={deviceId:string;protocolDeviceId:number|null;identity:{version:1;x25519PublicKey:string;ed25519PublicKey:string}|null;createdAt:number};
export type InboxItem={messageId:string;requestId:string;createdAt:number};
export function canonical(value:Json):string{
 if(value===null||typeof value!=='object')return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
}
function bytes(s:string){return Uint8Array.from(s.split('').map(c=>c.charCodeAt(0)));}
export function challengeText(ch:Challenge){return bytes(canonical(['ferv-chat-device-v3',ch.uid,ch.actor,ch.operation,ch.payloadHash,ch.id,ch.expiresAt]));}
export type TransportOptions={url:string;uid:string;getToken:()=>Promise<string>;seed:Uint8Array;hash:(text:string)=>Promise<string>;fetcher?:typeof fetch;random?:(n:number)=>Uint8Array};
export function createChatV3Transport(options:TransportOptions){
 const {uid,getToken,seed,hash}=options;
 const url=new URL(options.url);
 if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw new Error('O servidor de chat exige HTTPS.');
 const root=url.toString().replace(/\/$/,'');
 const signing=nacl.sign.keyPair.fromSeed(seed);
 const fetcher=options.fetcher??fetch;
 // Uma ida por operação (/call) quando o servidor aceita; senão, o fluxo antigo de duas idas.
 let direct=true,offset=0;
 // Aleatório lido na hora (não no carregamento do tweetnacl): no Android o gerador do Expo é instalado depois.
 const random=options.random??((n:number)=>{const c=globalThis.crypto;if(typeof c?.getRandomValues!=='function')throw new Error('Fonte de aleatoriedade segura indisponível.');return c.getRandomValues(new Uint8Array(n));});
 async function post(path:string,body:object){
  const token=await getToken();
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),20000);
  try{
   const response=await fetcher(root+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:abort.signal,redirect:'error'});
   // Relógio do servidor (cabeçalho Date): o desafio de uma ida usa a hora dele, não a do celular.
   const date=Date.parse(response.headers?.get?.('date')??'');if(Number.isFinite(date))offset=date+500-Date.now();
   if(!response.ok)throw Object.assign(new Error('Operação de chat recusada ('+response.status+').'),{status:response.status});
   return await response.json();
  }finally{clearTimeout(timer);}
 }
 async function call<T>(operation:string,actor:string|null,payload:{[key:string]:Json},newSeed?:Uint8Array):Promise<T>{
  const payloadHash=await hash(canonical(payload));
  if(direct){
   const mine:Challenge={id:hex(random(32)),uid,actor,operation,payloadHash,expiresAt:Date.now()+offset+60000};
   const proof=challengeText(mine);
   try{return await post('/call',{challenge:mine,payload,signature:hex(nacl.sign.detached(proof,signing.secretKey)),...(newSeed?{newSignature:hex(nacl.sign.detached(proof,nacl.sign.keyPair.fromSeed(newSeed).secretKey))}:{})});}
   catch(e){
    const status=(e as {status?:number}).status;
    if(status===404||status===405)direct=false;
    // 400 pode ser relógio fora do intervalo: tenta pelo fluxo de duas idas; outros erros sobem como antes.
    else if(status!==400)throw e;
   }
  }
  const ch:Challenge=await post('/issue',{operation,actor,payload});
  if(ch.uid!==uid||ch.actor!==actor||ch.operation!==operation||ch.payloadHash!==payloadHash||!(/^[0-9a-f]{64}$/).test(ch.id)||!Number.isSafeInteger(ch.expiresAt)||ch.expiresAt<Date.now()||ch.expiresAt>Date.now()+150000)throw new Error('Desafio de autenticação inválido.');
  const message=challengeText(ch),signature=hex(nacl.sign.detached(message,signing.secretKey));
  const newSignature=newSeed?hex(nacl.sign.detached(message,nacl.sign.keyPair.fromSeed(newSeed).secretKey)):undefined;
  return post('/execute',{challengeId:ch.id,payload,signature,...(newSignature?{newSignature}:{})});
 }
 return {publicKey:hex(signing.publicKey),call,signDevice:(data:Uint8Array)=>hex(nacl.sign.detached(data,signing.secretKey)),
  enroll:()=>call<{deviceId:string}>('first',null,{signingPublicKey:hex(signing.publicKey)}),
  listOwnDevices:(actor:string)=>call<{devices:RemoteDevice[];revision:number}>('listOwnDevices',actor,{}),
  listPeerDevices:(actor:string,targetUid:string,requestId:string)=>call<{devices:RemoteDevice[];revision:number}>('listPeerDevices',actor,{targetUid,requestId}),
  listInbox:(actor:string,requestId:string)=>call<{items:InboxItem[]}>('listInbox',actor,{requestId}),
  revoke:(actor:string,target:string)=>call<{revoked:string}>('revoke',actor,{target}),
 };
}
