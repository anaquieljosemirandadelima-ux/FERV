'use strict';
// Device-authenticated transport for direct-device ratchet messages.
// No server-side decryption, no plaintext fields, no automatic V2 fallback.
const {createHash,randomBytes}=require('node:crypto');
const {sha}=require('./push.cjs');
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
const exact=(value,keys)=>assert(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===[...keys].sort().join(','),'Invalid relay fields');
const uint=(n,max=2147483647)=>Number.isSafeInteger(n)&&n>=1&&n<=max;
const uid=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x);
const device=x=>typeof x==='string'&&/^[0-9a-f]{32}$/.test(x);
const message=x=>typeof x==='string'&&/^[0-9a-f]{32}$/.test(x);
function b64(value,size){
 assert(typeof value==='string'&&value.length<=180000&&/^[A-Za-z0-9+/]+={0,2}$/.test(value),'Invalid base64');
 const bytes=Buffer.from(value,'base64');assert(bytes.toString('base64')===value&&(size===undefined?bytes.length>=1&&bytes.length<=120000:bytes.length===size),'Invalid encoded length');
 return bytes;
}
function publicRecord(key,bytes,signed){
 exact(key,signed?['keyId','publicKey','signature']:['keyId','publicKey']);
 assert(uint(key.keyId),'Invalid prekey ID');b64(key.publicKey,bytes);if(signed)b64(key.signature,64);
}
function bundle(value){
 exact(value,['registrationId','deviceId','identity','ecSignedPreKey','ecOneTimePreKey','kemOneTimePreKey']);
 assert(uint(value.registrationId,65535)&&uint(value.deviceId,5),'Invalid registration');
 exact(value.identity,['version','x25519PublicKey','ed25519PublicKey']);assert(value.identity.version===1,'Invalid identity version');
 b64(value.identity.x25519PublicKey,32);b64(value.identity.ed25519PublicKey,32);
 publicRecord(value.ecSignedPreKey,32,true);publicRecord(value.ecOneTimePreKey,32,false);
 const kem= value.kemOneTimePreKey;publicRecord(kem,1569,true);assert(b64(kem.publicKey,1569)[0]===10,'Invalid KEM tag');
 assert(value.ecSignedPreKey.publicKey!==value.ecOneTimePreKey.publicKey,'Repeated EC key');
}
function peer(p){
 assert(uid(p.targetUid)&&device(p.targetDevice),'Invalid target');
 assert(typeof p.requestId==='string'&&/^[a-zA-Z0-9_-]{1,128}:[a-zA-Z0-9_-]{1,128}$/.test(p.requestId),'Invalid contact');
}
function validate(operation,p){
 if(operation==='publishBundle'){
  exact(p,['version','bundles']);assert(uint(p.version)&&Array.isArray(p.bundles)&&p.bundles.length>=1&&p.bundles.length<=10,'Invalid bundle count');
  for(const b of p.bundles)bundle(b);
  const first=p.bundles[0];
  for(const b of p.bundles)assert(b.registrationId===first.registrationId&&b.deviceId===first.deviceId&&JSON.stringify(b.identity)===JSON.stringify(first.identity)&&JSON.stringify(b.ecSignedPreKey)===JSON.stringify(first.ecSignedPreKey),'Inconsistent bundle');
  assert(new Set(p.bundles.map(b=>b.ecOneTimePreKey.publicKey)).size===p.bundles.length&&new Set(p.bundles.map(b=>b.kemOneTimePreKey.publicKey)).size===p.bundles.length,'Repeated one-time key');
 }else if(operation==='listOwnDevices'||operation==='bundleStatus'){
  exact(p,[]);
 }else if(operation==='listPeerDevices'){
  exact(p,['targetUid','requestId']);assert(uid(p.targetUid)&&typeof p.requestId==='string'&&/^[a-zA-Z0-9_-]{1,128}:[a-zA-Z0-9_-]{1,128}$/.test(p.requestId),'Invalid contact');
 }else if(operation==='listInbox'){
  exact(p,['requestId']);assert(typeof p.requestId==='string'&&/^[a-zA-Z0-9_-]{1,128}:[a-zA-Z0-9_-]{1,128}$/.test(p.requestId),'Invalid contact');
 }else if(operation==='claimBundle'){
  exact(p,['targetUid','targetDevice','requestId']);peer(p);
 }else if(operation==='readInbox'){
  exact(p,['requestId']);assert(typeof p.requestId==='string'&&/^[a-zA-Z0-9_-]{1,128}:[a-zA-Z0-9_-]{1,128}$/.test(p.requestId),'Invalid contact');
 }else if(operation==='ackEnvelopes'){
  exact(p,['messageIds']);assert(Array.isArray(p.messageIds)&&p.messageIds.length>=1&&p.messageIds.length<=50&&p.messageIds.every(message)&&new Set(p.messageIds).size===p.messageIds.length,'Invalid message IDs');
 }else if(operation==='sendEnvelope'){
  // silent: confirmação de entrega (dois tiques), sem notificação nem atividade.
  exact(p,p.silent===undefined?['targetUid','targetDevice','requestId','messageId','ciphertext']:['targetUid','targetDevice','requestId','messageId','ciphertext','silent']);peer(p);assert(p.silent===undefined||p.silent===true,'Invalid flag');assert(message(p.messageId),'Invalid message ID');b64(p.ciphertext);
 }else if(operation==='readEnvelope'||operation==='ackEnvelope'){
  exact(p,['messageId']);assert(message(p.messageId),'Invalid message ID');
 }else return false;
 return true;
}
const devicePath=(uid,id)=>'chatV3Accounts/'+uid+'/devices/'+id;
const messagePath=(uid,id,msg)=>devicePath(uid,id)+'/inbox/'+msg;
async function contact(tx,uid,target,requestId){
 assert(uid!==target,'Use separate own-device sync');
 assert(!await tx.get('accountRestrictions/'+target),'Contact restricted');
 const r=await tx.get('requests/'+requestId);
 assert(r&&r.status==='accepted'&&((r.from===uid&&r.to===target)||(r.to===uid&&r.from===target)),'Contact not accepted');
 const a=await tx.get('users/'+uid+'/blocks/'+target),b=await tx.get('users/'+target+'/blocks/'+uid);
 assert(!a&&!b,'Contact blocked');
}
const hash=value=>createHash('sha256').update(value).digest('hex');
async function execute({tx,uid,actorId,actor,operation,payload:p,time}){
 const path=devicePath(uid,actorId);
 if(operation==='bundleStatus')return {version:actor.bundleVersion??0,remaining:Math.max(0,(actor.bundles?.length??0)-(actor.bundleNext??0)),rotatedAt:actor.bundleRotatedAt??0};
 if(operation==='listOwnDevices'||operation==='listPeerDevices'){
  const target=operation==='listOwnDevices'?uid:p.targetUid;
  if(target!==uid)await contact(tx,uid,target,p.requestId);
  const state=await tx.get('chatV3Accounts/'+target),rows=[];
  for(const id of state?.devices??[]){
   const d=await tx.get(devicePath(target,id));
   if(d?.active===true)rows.push({deviceId:id,protocolDeviceId:d.protocolDeviceId??null,identity:d.protocolIdentity??null,createdAt:d.createdAt});
  }
  return {devices:rows,revision:state?.revision??0};
 }
 if(operation==='listInbox'){
  const r=await tx.get('requests/'+p.requestId);
  assert(r&&r.status==='accepted'&&(r.from===uid||r.to===uid),'Contact not accepted');
  const other=r.from===uid?r.to:r.from;await contact(tx,uid,other,p.requestId);
  const items=(actor.pendingInbox??[]).filter(e=>e.requestId===p.requestId).slice(0,100);
  return {items};
 }
 // Caixa de entrada com os envelopes inteiros numa ida só (antes: listar e depois ler um por um).
 if(operation==='readInbox'){
  const r=await tx.get('requests/'+p.requestId);
  assert(r&&r.status==='accepted'&&(r.from===uid||r.to===uid),'Contact not accepted');
  const other=r.from===uid?r.to:r.from;await contact(tx,uid,other,p.requestId);
  const pending=(actor.pendingInbox??[]).filter(e=>e.requestId===p.requestId).slice(0,50),items=[];
  for(const e of pending){const m=await tx.get(messagePath(uid,actorId,e.messageId));if(m&&!m.acknowledged&&m.requestId===p.requestId)items.push({senderUid:m.senderUid,senderDevice:m.senderDevice,senderProtocolDevice:m.senderProtocolDevice,requestId:m.requestId,messageId:m.messageId,ciphertext:m.ciphertext,createdAt:m.createdAt});}
  return {items};
 }
 if(operation==='ackEnvelopes'){
  // Firestore: todas as leituras antes das escritas.
  const found=[],checked=new Set();
  for(const id of p.messageIds){
   const destination=messagePath(uid,actorId,id),old=await tx.get(destination);
   if(!old)continue;const k=old.senderUid+'|'+old.requestId;
   if(!checked.has(k)){await contact(tx,uid,old.senderUid,old.requestId);checked.add(k);}
   found.push([destination,old]);
  }
  for(const [destination,old] of found)if(!old.acknowledged){const {ciphertext,...rest}=old;tx.set(destination,{...rest,acknowledged:true,acknowledgedAt:time});}
  const done=new Set(found.map(([,old])=>old.messageId));
  if(done.size)tx.set(path,{...actor,pendingInbox:(actor.pendingInbox??[]).filter(e=>!done.has(e.messageId))});
  return {acknowledged:[...done]};
 }
 if(operation==='publishBundle'){
  assert(p.version===(actor.bundleVersion??0)+1,'Stale bundle version');
  // A signed challenge binds the entire public bundle to this exact registered device.
  // The SDK verifies the embedded signed prekeys when establishing a session.
  const first=p.bundles[0],signing=Buffer.from(first.identity.ed25519PublicKey,'base64').toString('hex');
  assert(signing===actor.signingPublicKey,'Bundle identity not bound to device');
  assert(!actor.protocolIdentity||JSON.stringify(actor.protocolIdentity)===JSON.stringify(first.identity),'Unexpected identity change');
  assert(!actor.protocolRegistrationId||actor.protocolRegistrationId===first.registrationId,'Unexpected registration change');
  assert(!actor.protocolDeviceId||actor.protocolDeviceId===first.deviceId,'Unexpected protocol device change');
  const paths=p.bundles.flatMap(b=>[b.ecOneTimePreKey.publicKey,b.kemOneTimePreKey.publicKey]).map(key=>path+'/usedBundleKeys/'+hash(key));
  for(const k of paths)assert(!(await tx.get(k)),'Reused bundle prekey');
  for(const k of paths)tx.create(k,{version:p.version});
  tx.set(path,{...actor,protocolIdentity:first.identity,protocolRegistrationId:first.registrationId,protocolDeviceId:first.deviceId,bundleVersion:p.version,bundles:p.bundles,bundleNext:0,bundleRotatedAt:time});
  return {version:p.version,remaining:p.bundles.length};
 }
 if(operation==='claimBundle'||operation==='sendEnvelope'){
  await contact(tx,uid,p.targetUid,p.requestId);
  const targetPath=devicePath(p.targetUid,p.targetDevice),target=await tx.get(targetPath);
  assert(target&&target.active===true,'Recipient device unavailable');
  assert(actor.protocolIdentity&&target.protocolIdentity,'Protocol identity not provisioned');
  if(operation==='claimBundle'){
   assert(Array.isArray(target.bundles)&&target.bundleNext<target.bundles.length,'One-time bundles exhausted');
   const selected=target.bundles[target.bundleNext];tx.set(targetPath,{...target,bundleNext:target.bundleNext+1});
   return {bundle:selected,deviceId:p.targetDevice};
  }
  const destination=messagePath(p.targetUid,p.targetDevice,p.messageId),old=await tx.get(destination);
  const envelope={senderUid:uid,senderDevice:actorId,senderProtocolDevice:actor.protocolDeviceId,requestId:p.requestId,messageId:p.messageId,ciphertext:p.ciphertext,createdAt:time,acknowledged:false};
  if(old){assert(old.senderUid===uid&&old.senderDevice===actorId&&old.requestId===p.requestId&&old.ciphertextHash===hash(p.ciphertext),'Message ID collision');return {messageId:p.messageId,duplicate:true,createdAt:old.createdAt,...(p.silent?{}:{pushJob:sha(uid+':'+p.targetUid+':'+p.messageId)})};}
  const job=sha(uid+':'+p.targetUid+':'+p.messageId),jobPath='chatV3PushJobs/'+job,existingJob=p.silent?true:await tx.get(jobPath);
  const pending=target.pendingInbox??[];assert(pending.length<200,'Recipient inbox full');
  tx.create(destination,{...envelope,ciphertextHash:hash(p.ciphertext)});
  tx.set(targetPath,{...target,pendingInbox:[...pending,{messageId:p.messageId,requestId:p.requestId,createdAt:time}]});
  tx.set('chatV3Wake/'+p.targetUid,{updatedAt:time,revision:randomBytes(16).toString('hex')});
  if(!existingJob){tx.create(jobPath,{target:p.targetUid,actor:uid,requestId:p.requestId,kind:'message',status:'pending',createdAt:time,attempts:0});tx.create('users/'+p.targetUid+'/activity/message:'+job,{actor:uid,kind:'message',requestId:p.requestId,createdAt:time});}
  return {messageId:p.messageId,duplicate:false,createdAt:time,...(p.silent?{}:{pushJob:job})};
 }
 if(operation==='readEnvelope'||operation==='ackEnvelope'){
  const destination=messagePath(uid,actorId,p.messageId),old=await tx.get(destination);
  assert(old,'Envelope unavailable');await contact(tx,uid,old.senderUid,old.requestId);
  if(operation==='readEnvelope'){
   assert(!old.acknowledged,'Envelope acknowledged');
   return {senderUid:old.senderUid,senderDevice:old.senderDevice,senderProtocolDevice:old.senderProtocolDevice,requestId:old.requestId,messageId:old.messageId,ciphertext:old.ciphertext,createdAt:old.createdAt};
  }
  if(!old.acknowledged){const {ciphertext,...rest}=old;tx.set(destination,{...rest,acknowledged:true,acknowledgedAt:time});tx.set(path,{...actor,pendingInbox:(actor.pendingInbox??[]).filter(e=>e.messageId!==p.messageId)});}
  return {messageId:p.messageId,acknowledged:true};
 }
 throw new Error('Unsupported relay operation');
}
module.exports={validate,execute};
