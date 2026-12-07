'use strict';
// Bounded encrypted blob transport on the existing Firestore relay, no Cloud Storage.
const {createHash}=require('node:crypto');
const check=(c,m)=>{if(!c)throw new Error(m);};
const MAX=2*1024*1024,CHUNK=48*1024,MAX_TOTAL=12*1024*1024,TTL=7*86400000,UPLOAD_TTL=30*60000;
const id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const uid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const request=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}:[A-Za-z0-9_-]{1,128}$/.test(x);
const exact=(p,keys)=>check(p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).sort().join(',')===[...keys].sort().join(','),'Invalid media fields');
const path=(owner,mediaId)=>'chatV3Media/'+owner+'/items/'+mediaId;
const quota=owner=>'chatV3Media/'+owner;
const hash=s=>createHash('sha256').update(s).digest('hex');
function decode(s){check(typeof s==='string'&&s.length<=66000&&/^[A-Za-z0-9+/]+={0,2}$/.test(s),'Invalid media chunk');const b=Buffer.from(s,'base64');check(b.toString('base64')===s&&b.length>0&&b.length<=CHUNK,'Invalid media chunk length');return b;}
function validate(op,p){
 if(op==='mediaBegin'){exact(p,['mediaId','requestId','targetUid','targetDevices','bytes','digest','albumId']);check(id(p.mediaId)&&Array.isArray(p.targetDevices)&&((p.targetUid===null&&p.requestId===null&&p.targetDevices.length===0&&p.albumId!==null)||(request(p.requestId)&&uid(p.targetUid)&&p.targetDevices.length>=1&&p.targetDevices.length<=8&&p.targetDevices.every(id)&&new Set(p.targetDevices).size===p.targetDevices.length)),'Invalid recipient');check(Number.isSafeInteger(p.bytes)&&p.bytes>40&&p.bytes<=MAX+40&&/^[a-f0-9]{64}$/.test(p.digest),'Invalid media size');check(p.albumId===null||typeof p.albumId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(p.albumId),'Invalid album');}
 else if(op==='mediaPut'){exact(p,['mediaId','index','chunk']);check(id(p.mediaId)&&Number.isSafeInteger(p.index)&&p.index>=0&&p.index<44,'Invalid chunk');decode(p.chunk);}
 else if(op==='mediaCommit'||op==='mediaRemove'){exact(p,['mediaId']);check(id(p.mediaId),'Invalid media');}
 else if(op==='mediaInfo'){exact(p,['owner','mediaId']);check(uid(p.owner)&&id(p.mediaId),'Invalid media');}
 else if(op==='mediaGet'){exact(p,['owner','mediaId','index']);check(uid(p.owner)&&id(p.mediaId)&&Number.isSafeInteger(p.index)&&p.index>=0&&p.index<44,'Invalid chunk');}
 else return false;return true;
}
async function contact(tx,owner,other,requestId){
 check(!await tx.get('accountRestrictions/'+owner)&&!await tx.get('accountRestrictions/'+other),'Contact restricted');
 const r=await tx.get('requests/'+requestId);
 check(r&&r.status==='accepted'&&((r.from===owner&&r.to===other)||(r.to===owner&&r.from===other)),'Contact not accepted');
 check(!await tx.get('users/'+owner+'/blocks/'+other)&&!await tx.get('users/'+other+'/blocks/'+owner),'Contact blocked');
}
async function album(tx,owner,viewer,albumId,time){
 if(!albumId)return null;
 if(viewer===null){const a=await tx.get('albums/'+albumId);check(a&&a.owner===owner&&!a.archived,'Album unavailable');return null;}
 const a=await tx.get('albums/'+albumId),g=await tx.get('albumShares/'+owner+':'+albumId+':'+viewer);
 check(a&&a.owner===owner&&!a.archived&&g&&g.owner===owner&&g.viewer===viewer&&g.albumId===albumId&&g.expiresAt?.toMillis?.()>time,'Album access unavailable');const generation=g.createdAt?.toMillis?.();check(Number.isSafeInteger(generation),'Invalid album grant');return {expiresAt:g.expiresAt.toMillis(),generation};
}
async function execute({tx,uid:actorUid,actorId,operation:op,payload:p,time}){
 const owner=p.owner??actorUid,ref=path(owner,p.mediaId),m=await tx.get(ref);
 if(op==='mediaBegin'){
  if(p.targetUid!==null)await contact(tx,actorUid,p.targetUid,p.requestId);const grant=await album(tx,actorUid,p.targetUid,p.albumId,time);
  for(const d of p.targetDevices){const remote=await tx.get('chatV3Accounts/'+p.targetUid+'/devices/'+d);check(remote?.active===true,'Recipient revoked');}
  if(m){check(m.actor===actorId&&m.digest===p.digest&&m.bytes===p.bytes&&m.requestId===p.requestId&&m.targetUid===p.targetUid&&JSON.stringify(m.targetDevices)===JSON.stringify(p.targetDevices)&&m.albumId===p.albumId,'Media ID collision');return {chunks:m.chunks};}
  const q=await tx.get(quota(owner)),items=q?.items??[],expired=items.filter(x=>x.expiresAt!==null&&x.expiresAt<=time).slice(0,5);
  const keep=items.filter(x=>!expired.some(e=>e.id===x.id));
  const used=Math.max(0,(q?.used??0)-expired.reduce((n,x)=>n+x.bytes,0));
  check(used+p.bytes<=MAX_TOTAL&&keep.length<100,'Media storage quota reached');
  const chunks=Math.ceil(p.bytes/CHUNK),expiresAt=p.targetUid===null?null:(grant?.expiresAt??time+TTL),cleanupAt=Math.min(expiresAt??Infinity,time+UPLOAD_TTL);
  for(const e of expired){const old=path(owner,e.id);for(let i=0;i<e.chunks;i++)tx.delete(old+'/chunks/'+i);tx.delete(old);}
  tx.set(quota(owner),{used:used+p.bytes,items:[...keep,{id:p.mediaId,bytes:p.bytes,chunks,expiresAt:cleanupAt}]});
  tx.create(ref,{...p,owner,actor:actorId,chunks,received:[],complete:false,createdAt:time,expiresAt,cleanupAt,uploadUntil:cleanupAt,grantGeneration:grant?.generation??null});
  return {chunks};
 }
 check(m,'Media unavailable');
 if(op==='mediaRemove'){
  check(owner===actorUid&&m.actor===actorId,'Media owner required');
  const q=await tx.get(quota(owner));
  for(let i=0;i<m.chunks;i++)tx.delete(ref+'/chunks/'+i);
  tx.delete(ref);tx.set(quota(owner),{used:Math.max(0,(q?.used??0)-m.bytes),items:(q?.items??[]).filter(x=>x.id!==p.mediaId)});return {removed:true};
 }
 if(op==='mediaPut'||op==='mediaCommit'){
  check(m.actor===actorId&&m.owner===actorUid&&(m.expiresAt===null||m.expiresAt>time)&&(m.complete||m.uploadUntil>time),'Media upload unavailable');
  if(m.targetUid!==null)await contact(tx,owner,m.targetUid,m.requestId);const grant=await album(tx,owner,m.targetUid,m.albumId,time);if(grant)check(grant.generation===m.grantGeneration,'Album grant replaced');
  if(op==='mediaPut'){
   const bytes=decode(p.chunk);check(p.index<m.chunks&&bytes.length===Math.min(CHUNK,m.bytes-p.index*CHUNK),'Invalid chunk size');
   const cp=ref+'/chunks/'+p.index,old=await tx.get(cp);
   if(old){check(old.digest===hash(p.chunk),'Chunk collision');return {stored:true};}
   check(!m.complete,'Upload already complete');tx.create(cp,{data:p.chunk,digest:hash(p.chunk)});tx.set(ref,{...m,received:[...m.received,p.index]});return {stored:true};
  }
  check(m.received.length===m.chunks,'Upload incomplete');
  if(!m.complete){const q=await tx.get(quota(owner));check(q?.items?.some(x=>x.id===p.mediaId),'Media quota record missing');tx.set(ref,{...m,complete:true,cleanupAt:m.expiresAt});tx.set(quota(owner),{...q,items:q.items.map(x=>x.id===p.mediaId?{...x,expiresAt:m.expiresAt}:x)});}return {complete:true};
 }
 check(m.complete&&(m.expiresAt===null||m.expiresAt>time),'Media expired or incomplete');
 if(owner!==actorUid){check(m.targetUid===actorUid&&m.targetDevices.includes(actorId),'Media access denied');await contact(tx,owner,actorUid,m.requestId);const grant=await album(tx,owner,actorUid,m.albumId,time);if(grant)check(grant.generation===m.grantGeneration,'Album grant replaced');}
 else {check(m.actor===actorId,'Media belongs to a different device');if(m.albumId)await album(tx,owner,null,m.albumId,time);}
 if(op==='mediaInfo')return {bytes:m.bytes,chunks:m.chunks,digest:m.digest,expiresAt:m.expiresAt};
 const chunk=await tx.get(ref+'/chunks/'+p.index);check(p.index<m.chunks&&chunk,'Chunk unavailable');return {chunk:chunk.data};
}
module.exports={validate,execute,MAX,CHUNK};
