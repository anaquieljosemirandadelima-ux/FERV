'use strict';
// Disabled unless the operator explicitly enables the deletion worker.
// Only a previously authenticated, explicitly confirmed self-service request is eligible.
// A restriction survives the purge to reject already-issued authentication tokens.
const {randomUUID}=require('node:crypto');
const validUid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const PAGE=10,LEASE=10*60000,RETRY=60000;
const rootNames=['chatV3Accounts','chatV3Challenges','chatV3Media','chatV3P2P','chatV3PushAccounts','chatV3Wake','chatV3Limits','chatV3SocialLimits','discoveryLimits','chatV3CallInvites','chatV3CallSlots','chatKeys','discoveries','presence','profiles','users','statuses','verificationRequests'];
const scans=[
 ['collection','likes','from'],['collection','likes','to'],
 ['collection','requests','from'],['collection','requests','to'],
 ['collection','albums','owner'],['collection','albumShares','owner'],['collection','albumShares','viewer'],
 ['collection','chatV3PushTokens','uid'],['collection','chatV3PushJobs','actor'],['collection','chatV3PushJobs','target'],
 ['collection','chatV3Calls','caller'],['collection','chatV3Calls','callee'],
 ['collection','chatV3CallInvites','other'],
 ['group','inbox','senderUid'],['group','items','targetUid'],['group','sessions','targetUid'],['group','activity','actor'],
 ['group','profileViews','viewer']
];
const check=(x,m)=>{if(!x)throw Error(m);};
function deletionWorker({db,auth,now=Date.now,enabled=false}){
 async function claim(uid){
  const ref=db.doc('privacyRequests/'+uid),leaseId=randomUUID(),time=now();
  return db.runTransaction(async tx=>{
   const s=await tx.get(ref),p=s.data(),restriction=await tx.get(db.doc('accountRestrictions/'+uid));
   if(!p||p.uid!==uid||p.confirmed!==true||p.state==='completed'||(p.nextAttemptAt??0)>time||(p.leaseUntil??0)>time||!restriction.exists)return null;
   check(['pending','processing'].includes(p.state),'Invalid request state');
   const next={...p,state:'processing',leaseId,leaseUntil:time+LEASE,step:p.step??0};
   tx.set(ref,next);return next;
  });
 }
 async function progress(uid,job,patch){
  return db.runTransaction(async tx=>{
   const ref=db.doc('privacyRequests/'+uid),s=await tx.get(ref),p=s.data();
   if(!p||p.leaseId!==job.leaseId)return false;
   tx.set(ref,{...p,...patch,leaseUntil:0,leaseId:null});return true;
  });
 }
 function groupPathOk(kind,path){
  return kind==='inbox'?/^chatV3Accounts\/[^/]+\/devices\/[^/]+\/inbox\/[^/]+$/.test(path)
   :kind==='items'?/^chatV3Media\/[^/]+\/items\/[^/]+$/.test(path)
   :kind==='sessions'?/^chatV3P2P\/[^/]+\/sessions\/[^/]+$/.test(path)
   :kind==='activity'?/^users\/[^/]+\/activity\/[^/]+$/.test(path)
   :kind==='profileViews'?/^users\/[^/]+\/profileViews\/[^/]+$/.test(path):false;
 }
 async function removeMatch(uid,kind,doc){
  const path=doc.ref.path,p=path.split('/');
  if(kind==='inbox'){
   const parent=db.doc(p.slice(0,4).join('/'));
   await db.runTransaction(async tx=>{
    const s=await tx.get(doc.ref),d=s.data(),device=await tx.get(parent),v=device.data();
    if(!d||d.senderUid!==uid)return;
    if(v)tx.set(parent,{...v,pendingInbox:(v.pendingInbox??[]).filter(x=>x.messageId!==doc.id)});
    tx.delete(doc.ref);
   });return;
  }
  if(kind==='items'){
   // Remove only a matching recipient copy and adjust its owner's quota atomically.
   const quota=db.doc(p.slice(0,2).join('/'));
   await db.runTransaction(async tx=>{
    const s=await tx.get(doc.ref),d=s.data(),q=await tx.get(quota),v=q.data();
    if(!d||d.targetUid!==uid)return;
    check(Number.isSafeInteger(d.chunks)&&d.chunks>=1&&d.chunks<=44,'Invalid media chunk count');
    for(let i=0;i<d.chunks;i++)tx.delete(db.doc(path+'/chunks/'+i));
    tx.delete(doc.ref);
    if(v){const recorded=(v.items??[]).find(x=>x.id===doc.id);check(Number.isSafeInteger(d.bytes)&&d.bytes>0,'Invalid media bytes');tx.set(quota,{...v,used:Math.max(0,(v.used??0)-(recorded?d.bytes:0)),items:(v.items??[]).filter(x=>x.id!==doc.id)});}
   });return;
  }
  if(kind==='requests'){
   // Preserve other accounts' local copies, but remove server conversation and preferences.
   const d=doc.data(),other=d.from===uid?d.to:d.from;
   if(validUid(other)&&other!==uid)await db.doc('users/'+other+'/conversationPreferences/'+doc.id).delete();
   await db.recursiveDelete(doc.ref);return;
  }
  if(kind==='chatV3Calls'){
   const d=doc.data();
   await db.runTransaction(async tx=>{
    const current=await tx.get(doc.ref);if(!current.exists)return;
    const refs=[d.caller,d.callee].filter(validUid).flatMap(u=>['chatV3CallInvites/','chatV3CallSlots/'].map(x=>db.doc(x+u)));
    const snaps=await Promise.all(refs.map(r=>tx.get(r)));
    for(let i=0;i<refs.length;i++)if(snaps[i].data()?.callId===doc.id)tx.delete(refs[i]);
    tx.delete(doc.ref);
   });return;
  }
  // Tokens can be reassigned to a different UID. Recheck before deleting.
  await db.runTransaction(async tx=>{
   const s=await tx.get(doc.ref),d=s.data();if(!d)return;
   const fields={likes:['from','to'],albums:['owner'],albumShares:['owner','viewer'],chatV3PushTokens:['uid'],chatV3PushJobs:['actor','target'],chatV3CallInvites:['other'],sessions:['targetUid'],activity:['actor'],profileViews:['viewer']}[kind];
   check(fields,'Unexpected deletion collection');if(fields.some(k=>d[k]===uid))tx.delete(doc.ref);
  });
 }
 async function step(uid,job){
  const n=job.step;
  check(Number.isSafeInteger(n)&&n>=0&&n<=scans.length+rootNames.length+1,'Invalid deletion checkpoint');
  if(n<scans.length){
   const [type,kind,field]=scans[n],q=type==='group'?db.collectionGroup(kind):db.collection(kind);
   const s=await q.where(field,'==',uid).limit(PAGE).get();
   for(const doc of s.docs){
    if(type==='group')check(groupPathOk(kind,doc.ref.path),'Unexpected collection-group path');
    await removeMatch(uid,kind,doc);
   }
   return {step:s.docs.length? n:n+1,nextAttemptAt:now()};
  }
  const index=n-scans.length;
  if(index<rootNames.length){await db.recursiveDelete(db.doc(rootNames[index]+'/'+uid));return {step:n+1,nextAttemptAt:now()};}
  if(index===rootNames.length){
   // Only remove Auth after all server-side application data steps succeeded.
   try{await auth.deleteUser(uid);}catch(e){if(e?.code!=='auth/user-not-found')throw e;}
   return {step:n+1,nextAttemptAt:now()};
  }
  return {state:'completed',completedAt:now(),nextAttemptAt:null};
 }
 async function run(uid){
  if(!enabled||!validUid(uid))return false;
  const job=await claim(uid);if(!job)return false;
  try{return await progress(uid,job,await step(uid,job));}
  catch{await progress(uid,job,{nextAttemptAt:now()+RETRY,attempts:(job.attempts??0)+1});return false;}
 }
 // Returns how many requests advanced a checkpoint, so callers can repeat within a budget.
 async function drain(){
  if(!enabled)return 0;
  // Single-field index, completed requests excluded by null nextAttemptAt.
  const s=await db.collection('privacyRequests').where('nextAttemptAt','<=',now()).limit(5).get();
  let advanced=0;
  for(const d of s.docs)if(d.data().state!=='completed'&&await run(d.id).catch(()=>false))advanced++;
  return advanced;
 }
 return {run,drain};
}
module.exports={deletionWorker,scans,rootNames};
