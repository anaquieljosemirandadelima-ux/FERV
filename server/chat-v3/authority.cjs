'use strict';
// Camada de autorização de aparelhos para futura integração de protocolo ratchet.
// NÃO é um servidor HTTP, nem uma implementação de Double Ratchet.
// Dependências injetadas: Firebase Admin Auth e Firestore (ou adaptador de teste).
const {randomBytes,createHash,createPublicKey,verify}=require('node:crypto');
const relay=require('./relay.cjs');
const media=require('./media.cjs');
const p2p=require('./p2p.cjs');
const calls=require('./calls.cjs');
const VERSION='ferv-chat-device-v3';
const MAX_DEVICES=8, MAX_PREKEYS=20, CHALLENGE_MS=120000, RECENT_AUTH_MS=300000;
const ID=/^[a-zA-Z0-9_-]{1,128}$/, DEVICE=/^[0-9a-f]{32}$/, KEY=/^[0-9a-f]{64}$/;
function fail(message){throw new Error(message);}
function check(condition,message){if(!condition)fail(message);}
function exact(value,keys){
 check(value&&typeof value==='object'&&!Array.isArray(value),'Invalid payload');
 check(Object.keys(value).sort().join(',')===[...keys].sort().join(','),'Unexpected payload fields');
}
function canonical(value){
 if(value===null||typeof value!=='object')return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
}
function digest(value){return createHash('sha256').update(canonical(value)).digest('hex');}
function publicKey(hex){
 check(typeof hex==='string'&&KEY.test(hex),'Invalid public key');
 return createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(hex,'hex')]),format:'der',type:'spki'});
}
function proofText(challenge){
 return Buffer.from(canonical([VERSION,challenge.uid,challenge.actor,challenge.operation,challenge.payloadHash,challenge.id,challenge.expiresAt]));
}
function verifyProof(challenge,key,signature){
 check(typeof signature==='string'&&/^[0-9a-f]{128}$/.test(signature),'Invalid device proof');
 check(verify(null,proofText(challenge),publicKey(key),Buffer.from(signature,'hex')),'Invalid device proof');
}
function validDevice(id){check(typeof id==='string'&&DEVICE.test(id),'Invalid device ID');}
function validUid(uid){check(typeof uid==='string'&&ID.test(uid),'Invalid account ID');}
function validate(operation,payload){
 switch(operation){
  case 'first':case 'link':case 'resolveDevice':case 'requestLink':case 'approveLink':case 'replace':
   exact(payload,['signingPublicKey']);publicKey(payload.signingPublicKey);break;
  case 'listLinks':
   exact(payload,[]);break;
  case 'revoke':
   exact(payload,['target']);validDevice(payload.target);break;
  case 'rotate':
   exact(payload,['version','signedPublicPrekey','oneTimePublicPrekeys']);
   check(Number.isSafeInteger(payload.version)&&payload.version>=1,'Invalid version');
   check(typeof payload.signedPublicPrekey==='string'&&KEY.test(payload.signedPublicPrekey),'Invalid public prekey');
   check(Array.isArray(payload.oneTimePublicPrekeys)&&payload.oneTimePublicPrekeys.length>0&&payload.oneTimePublicPrekeys.length<=MAX_PREKEYS,'Invalid prekey count');
   check(payload.oneTimePublicPrekeys.every(k=>typeof k==='string'&&KEY.test(k)),'Invalid public prekey');
   check(new Set([payload.signedPublicPrekey,...payload.oneTimePublicPrekeys]).size===payload.oneTimePublicPrekeys.length+1,'Repeated public prekey');break;
  case 'claim':
   exact(payload,['targetUid','targetDevice','requestId']);validUid(payload.targetUid);validDevice(payload.targetDevice);
   check(typeof payload.requestId==='string'&&/^[a-zA-Z0-9_-]{1,128}:[a-zA-Z0-9_-]{1,128}$/.test(payload.requestId),'Invalid contact');break;
  default:check(calls.validate(operation,payload)||p2p.validate(operation,payload)||media.validate(operation,payload)||relay.validate(operation,payload),'Unsupported operation');
 }
}
function authority({auth,store,now=Date.now}){
 const account=uid=>'chatV3Accounts/'+uid;
 const device=(uid,id)=>account(uid)+'/devices/'+id;
 const challengePath=uid=>'chatV3Challenges/'+uid;
 const prekey=(uid,id,key)=>device(uid,id)+'/usedPublicKeys/'+key;
 async function user(token){
  // checkRevoked=true. Nunca aceitar UID fornecido pelo corpo da requisição.
  const claims=await auth.verifyIdToken(token,true);
  validUid(claims.uid);
  check(Number.isFinite(claims.auth_time),'Invalid authentication time');
  return claims;
 }
 function recent(claims,time){
  check(claims.auth_time*1000<=time+30000&&time-claims.auth_time*1000<=RECENT_AUTH_MS,'Recent Google authentication required');
 }
 async function issue(token,operation,actor,payload){
  const claims=await user(token);validate(operation,payload);
  const time=now();if(['first','link','revoke','requestLink','approveLink','replace'].includes(operation))recent(claims,time);
  if(['first','resolveDevice','requestLink','replace'].includes(operation))check(actor===null,'Device bootstrap must not have an actor');
  else validDevice(actor);
  const id=randomBytes(32).toString('hex'),challenge={id,uid:claims.uid,actor,operation,payloadHash:digest(payload),expiresAt:time+CHALLENGE_MS};
  await store.atomic(async tx=>{
   const profile=await tx.get('users/'+claims.uid);check(profile,'Account not registered');check(!await tx.get('accountRestrictions/'+claims.uid),'Account restricted');
   const path=challengePath(claims.uid),old=await tx.get(path);
   const live=(old?.challenges??[]).filter(c=>c.expiresAt>=time);
   const windowStart=Math.floor(time/60000)*60000,count=old?.windowStart===windowStart?(old.count??0):0;
   check(count<120&&live.length<32,'Too many outstanding challenges');
   tx.set(path,{...(old??{}),challenges:[...live,challenge],windowStart,count:count+1});
  });
  return challenge;
 }
 async function execute(token,challengeId,payload,signature,newSignature){
  check(typeof challengeId==='string'&&/^[0-9a-f]{64}$/.test(challengeId),'Invalid challenge');
  return run(token,payload,signature,newSignature,(bucket,uid,time)=>{
   const ch=bucket?.challenges?.find(c=>c.id===challengeId);
   check(ch&&ch.uid===uid&&ch.expiresAt>=time,'Expired, unknown or consumed challenge');
   return {ch,next:{...bucket,challenges:bucket.challenges.filter(c=>c.id!==challengeId&&c.expiresAt>=time)}};
  });
 }
 // Uma ida só: o aparelho monta e assina o desafio (id aleatório, validade curta). O servidor confere a
 // assinatura igual ao fluxo de duas etapas e guarda o id usado até expirar, então não dá para repetir.
 async function direct(token,challenge,payload,signature,newSignature){
  const c=challenge??{};
  check(typeof c.id==='string'&&/^[0-9a-f]{64}$/.test(c.id)&&typeof c.operation==='string'&&Number.isSafeInteger(c.expiresAt)&&typeof c.payloadHash==='string','Invalid challenge');
  return run(token,payload,signature,newSignature,(bucket,uid,time)=>{
   check(c.uid===uid&&c.expiresAt>=time&&c.expiresAt<=time+CHALLENGE_MS,'Challenge time out of range');
   if(['first','resolveDevice','requestLink','replace'].includes(c.operation))check(c.actor===null,'Device bootstrap must not have an actor');else validDevice(c.actor);
   const used=(bucket?.used??[]).filter(u=>u.expiresAt>=time);
   check(!used.some(u=>u.id===c.id),'Challenge already used');
   const windowStart=Math.floor(time/60000)*60000,count=bucket?.windowStart===windowStart?(bucket.count??0):0;
   check(count<240&&used.length<480,'Too many requests');
   const ch={id:c.id,uid,actor:c.actor,operation:c.operation,payloadHash:c.payloadHash,expiresAt:c.expiresAt};
   return {ch,next:{...(bucket??{}),challenges:(bucket?.challenges??[]).filter(x=>x.expiresAt>=time),used:[...used,{id:c.id,expiresAt:c.expiresAt}],windowStart,count:count+1}};
  });
 }
 async function run(token,payload,signature,newSignature,take){
  const claims=await user(token),uid=claims.uid;
  // IDs são gerados exclusivamente no servidor. Valor estável durante retries da transação.
  const allocated=randomBytes(16).toString('hex');
  return store.atomic(async tx=>{
   const time=now(),bucket=await tx.get(challengePath(uid)),{ch,next}=take(bucket,uid,time);
   validate(ch.operation,payload);check(ch.payloadHash===digest(payload),'Challenge payload changed');
   const accountState=await tx.get(account(uid));
   const registered=await tx.get('users/'+uid);check(registered,'Account not registered');check(!await tx.get('accountRestrictions/'+uid),'Account restricted');
   if(['first','link','revoke','requestLink','approveLink','replace'].includes(ch.operation))recent(claims,time);
   let actor=null;
   if(['first','resolveDevice','requestLink','replace'].includes(ch.operation)){
    check(ch.actor===null,'Invalid bootstrap actor');
    if(ch.operation==='first')check(!accountState,'Account already provisioned');
    verifyProof(ch,payload.signingPublicKey,signature);
   }else{
    check(accountState,'Account not provisioned');actor=await tx.get(device(uid,ch.actor));
    check(actor&&actor.active===true,'Device revoked or unknown');verifyProof(ch,actor.signingPublicKey,signature);
   }
   let result;
   if(ch.operation==='resolveDevice'){
    const mapping=await tx.get(account(uid)+'/signingKeys/'+payload.signingPublicKey);
    const existing=mapping?await tx.get(device(uid,mapping.deviceId)):null;
    result={deviceId:existing?.active===true?mapping.deviceId:null,registered:!!accountState,revoked:!!existing&&existing.active!==true};
   }else if(ch.operation==='requestLink'){
    check(accountState&&accountState.activeCount<MAX_DEVICES,'No available device slot');
    check(!(await tx.get(account(uid)+'/signingKeys/'+payload.signingPublicKey)),'Device signing key already registered');
    const pending=(accountState.pendingLinks??[]).filter(x=>x.expiresAt>time&&x.signingPublicKey!==payload.signingPublicKey);
    check(pending.length<8,'Too many pending links');
    tx.set(account(uid),{...accountState,pendingLinks:[...pending,{signingPublicKey:payload.signingPublicKey,expiresAt:time+600000}]});
    result={pending:true};
   }else if(ch.operation==='replace'){
    // Igual ao WhatsApp: entrar com o Google num celular novo desativa os aparelhos anteriores (exige login recente).
    check(accountState,'Account not provisioned');
    const signingPath=account(uid)+'/signingKeys/'+payload.signingPublicKey;
    check(!(await tx.get(signingPath)),'Device signing key already registered');
    const olds=[];for(const id of accountState.devices??[]){const d=await tx.get(device(uid,id));if(d&&d.active===true)olds.push([id,d]);}
    for(const [id,d] of olds)tx.set(device(uid,id),{signingPublicKey:d.signingPublicKey,active:false,version:d.version,createdAt:d.createdAt,revokedAt:time});
    tx.create(signingPath,{deviceId:allocated});
    tx.create(device(uid,allocated),{signingPublicKey:payload.signingPublicKey,active:true,version:0,createdAt:time});
    tx.set(account(uid),{activeCount:1,revision:(accountState.revision??0)+1,devices:[allocated],pendingLinks:[]});
    tx.set('chatV3Wake/'+uid,{updatedAt:time,revision:ch.id});
    result={deviceId:allocated,replaced:olds.length};
   }else if(ch.operation==='listLinks'){
    result={links:(accountState.pendingLinks??[]).filter(x=>x.expiresAt>time)};
   }else if(ch.operation==='first'||ch.operation==='link'||ch.operation==='approveLink'){
    if(ch.operation==='approveLink'){
     check(accountState.activeCount<MAX_DEVICES,'Device limit reached');
     check((accountState.pendingLinks??[]).some(x=>x.signingPublicKey===payload.signingPublicKey&&x.expiresAt>time),'Link request expired or unknown');
    }
    if(ch.operation==='link'){
     check(accountState.activeCount<MAX_DEVICES,'Device limit reached');verifyProof(ch,payload.signingPublicKey,newSignature);
     check(payload.signingPublicKey!==actor.signingPublicKey,'Linked device must have a distinct key');
    }
    const signingPath=account(uid)+'/signingKeys/'+payload.signingPublicKey;
    check(!(await tx.get(signingPath)),'Device signing key already registered');
    tx.create(signingPath,{deviceId:allocated});
    tx.create(device(uid,allocated),{signingPublicKey:payload.signingPublicKey,active:true,version:0,createdAt:time});
    tx.set(account(uid),{activeCount:(accountState?.activeCount??0)+1,revision:(accountState?.revision??0)+1,devices:[...(accountState?.devices??[]),allocated],pendingLinks:(accountState?.pendingLinks??[]).filter(x=>x.expiresAt>time&&x.signingPublicKey!==payload.signingPublicKey)});
    result={deviceId:allocated};
   }else if(ch.operation==='revoke'){
    check(payload.target!==ch.actor,'Use another active device to revoke this device');
    const target=await tx.get(device(uid,payload.target));check(target&&target.active===true,'Device revoked or unknown');
    check(accountState.activeCount>1,'Cannot revoke the last active device');
    tx.set(device(uid,payload.target),{signingPublicKey:target.signingPublicKey,active:false,version:target.version,createdAt:target.createdAt,revokedAt:time});
    tx.set(account(uid),{...accountState,activeCount:accountState.activeCount-1,revision:accountState.revision+1,devices:(accountState.devices??[]).filter(id=>id!==payload.target)});
    tx.set('chatV3Wake/'+uid,{updatedAt:time,revision:ch.id});
    result={revoked:payload.target};
   }else if(ch.operation==='rotate'){
    check(payload.version===actor.version+1,'Stale key version');
    const keys=[payload.signedPublicPrekey,...payload.oneTimePublicPrekeys];
    for(const key of keys)check(!(await tx.get(prekey(uid,ch.actor,key))),'Public prekey already used');
    for(const key of keys)tx.create(prekey(uid,ch.actor,key),{version:payload.version});
    tx.set(device(uid,ch.actor),{...actor,version:payload.version,signedPublicPrekey:payload.signedPublicPrekey,oneTimePublicPrekeys:payload.oneTimePublicPrekeys,next:0,rotatedAt:time});
    result={version:payload.version,remaining:payload.oneTimePublicPrekeys.length};
   }else if(ch.operation==='claim'){
    const target=payload.targetUid,targetDevice=payload.targetDevice;
    check(target!==uid,'Use device linking for own devices');
    check(!await tx.get('accountRestrictions/'+target),'Recipient restricted');
    const contact=await tx.get('requests/'+payload.requestId);
    check(contact&&contact.status==='accepted'&&((contact.from===uid&&contact.to===target)||(contact.to===uid&&contact.from===target)),'Contact not accepted');
    const blockA=await tx.get('users/'+uid+'/blocks/'+target),blockB=await tx.get('users/'+target+'/blocks/'+uid);
    check(!blockA&&!blockB,'Contact blocked');
    const remote=await tx.get(device(target,targetDevice));
    check(remote&&remote.active===true&&remote.version>0,'Recipient device unavailable');
    check(Number.isSafeInteger(remote.next)&&remote.next<remote.oneTimePublicPrekeys.length,'One-time prekeys exhausted');
    const oneTimePublicPrekey=remote.oneTimePublicPrekeys[remote.next];
    tx.set(device(target,targetDevice),{...remote,next:remote.next+1});
    result={deviceId:targetDevice,version:remote.version,signedPublicPrekey:remote.signedPublicPrekey,oneTimePublicPrekey};
   }
   else if(ch.operation.startsWith('call'))result=await calls.execute({tx,uid,actorId:ch.actor,actor,operation:ch.operation,payload,time});
   else if(ch.operation.startsWith('p2p'))result=await p2p.execute({tx,uid,actorId:ch.actor,actor,operation:ch.operation,payload,time});
   else if(ch.operation.startsWith('media'))result=await media.execute({tx,uid,actorId:ch.actor,actor,operation:ch.operation,payload,time});
   else result=await relay.execute({tx,uid,actorId:ch.actor,actor,operation:ch.operation,payload,time});
   tx.set(challengePath(uid),next);
   return result;
  });
 }
 return {issue,execute,direct};
}
// Produção: passar instância de Firestore Admin; não disponibilizar esse adaptador ao cliente.
function adminStore(db){
 return {atomic:fn=>db.runTransaction(tx=>fn({
  get:async path=>{const s=await tx.get(db.doc(path));return s.exists?s.data():null;},
  create:(path,value)=>tx.create(db.doc(path),value),
  set:(path,value)=>tx.set(db.doc(path),value),
  delete:path=>tx.delete(db.doc(path)),
 }))};
}
module.exports={authority,adminStore,proofText,digest};
