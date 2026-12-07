'use strict';
const {createHash}=require('node:crypto');
const sha=x=>createHash('sha256').update(x).digest('hex');
const validToken=t=>typeof t==='string'&&t.length>=20&&t.length<=4096&&/^[A-Za-z0-9_:.\-]+$/.test(t);
const MAX_INSTALLATIONS=8,TTL=30*86400000;
function pushService({auth,db,messaging,now=Date.now}){
 async function register(token,p){
  const claims=await auth.verifyIdToken(token,true),uid=claims.uid;
  if(!p||!validToken(p.token)||typeof p.enabled!=='boolean'||Object.keys(p).length!==2)throw Error('Invalid registration');
  const id=sha(p.token),ref=db.doc('chatV3PushTokens/'+id),account=db.doc('chatV3PushAccounts/'+uid);
  await db.runTransaction(async tx=>{
   const profile=await tx.get(db.doc('users/'+uid));if(!profile.exists)throw Error('Account unavailable');
   const restriction=await tx.get(db.doc('accountRestrictions/'+uid));if(p.enabled&&restriction.exists)throw Error('Account restricted');
   const a=await tx.get(account),old=await tx.get(ref);
   const oldUid=old.data()?.uid,prior=oldUid&&oldUid!==uid?db.doc('chatV3PushAccounts/'+oldUid):null;
   const previous=prior?await tx.get(prior):null;
   const tokens=(a.data()?.tokens??[]).filter(x=>x!==id);
   if(p.enabled&&tokens.length>=MAX_INSTALLATIONS)throw Error('Too many notification installations');
   if(!p.enabled&&oldUid!==uid)return;
   if(prior)tx.set(prior,{tokens:(previous.data()?.tokens??[]).filter(x=>x!==id)});
   tx.set(account,{tokens:p.enabled?[...tokens,id]:tokens});
   if(p.enabled)tx.set(ref,{uid,token:p.token,expiresAt:now()+TTL});else tx.delete(ref);
  });return {enabled:p.enabled};
 }
 async function social(token,p){
  const {uid}=await auth.verifyIdToken(token,true);
  if(!p||!['like','request','accepted'].includes(p.kind)||typeof p.id!=='string'||! /^[A-Za-z0-9_-]{1,128}:[A-Za-z0-9_-]{1,128}$/.test(p.id))throw Error('Invalid social event');
  const source=db.doc((p.kind==='like'?'likes':'requests')+'/'+p.id);
  const jobId=await db.runTransaction(async tx=>{
   const s=await tx.get(source),d=s.data();if(!d)throw Error('Event unavailable');
   const accepted=p.kind==='accepted',actor=accepted?d.to:d.from,target=accepted?d.from:d.to;
   if(actor!==uid||(p.kind==='request'&&d.status!=='pending')||(accepted&&d.status!=='accepted'))throw Error('Event unavailable');
   const createdAt=(accepted?d.updatedAt:d.createdAt)?.toMillis?.();if(!Number.isSafeInteger(createdAt)||createdAt>now()+30000||createdAt<now()-86400000)throw Error('Invalid or expired event time');
   const eventKey=p.kind+':'+p.id+':'+createdAt,jobId=sha(eventKey);
   const a=await tx.get(db.doc('users/'+actor+'/blocks/'+target)),b=await tx.get(db.doc('users/'+target+'/blocks/'+actor)),j=db.doc('chatV3PushJobs/'+jobId),old=await tx.get(j);
   const ar=await tx.get(db.doc('accountRestrictions/'+actor)),br=await tx.get(db.doc('accountRestrictions/'+target));
   if(a.exists||b.exists||ar.exists||br.exists)return null;if(old.exists)return jobId;
   tx.create(j,{target,actor,requestId:accepted?p.id:null,kind:p.kind,status:'pending',createdAt:now(),attempts:0});
   tx.create(db.doc('users/'+target+'/activity/'+eventKey),{actor,kind:p.kind,requestId:accepted?p.id:null,createdAt});return jobId;
  });if(jobId)await dispatch(jobId);return {ok:true};
 }
 async function dispatch(id){
  if(!messaging)return;
  const ref=db.doc('chatV3PushJobs/'+id);
  const job=await db.runTransaction(async tx=>{
   const s=await tx.get(ref),d=s.data(),time=now();
   if(!d||d.status==='sent'||d.status==='skipped'||(d.status==='sending'&&d.leaseUntil>time))return null;
   if(d.createdAt+86400000<time||d.attempts>=3){tx.set(ref,{...d,status:'skipped'});return null;}
   const a=await tx.get(db.doc('users/'+d.actor+'/blocks/'+d.target)),b=await tx.get(db.doc('users/'+d.target+'/blocks/'+d.actor));
   const ar=await tx.get(db.doc('accountRestrictions/'+d.actor)),br=await tx.get(db.doc('accountRestrictions/'+d.target));
   const prefs=d.requestId?await tx.get(db.doc('users/'+d.target+'/conversationPreferences/'+d.requestId)):null;
   const account=await tx.get(db.doc('chatV3PushAccounts/'+d.target));
   const tokens=[];for(const t of account.data()?.tokens??[]){if((d.finishedTokens??[]).includes(t))continue;const s=await tx.get(db.doc('chatV3PushTokens/'+t)),v=s.data();if(v?.uid===d.target&&v.expiresAt>time)tokens.push(v.token);}
   if(a.exists||b.exists||ar.exists||br.exists||prefs?.data()?.muted||!tokens.length){tx.set(ref,{...d,status:d.deliveredCount>0?'sent':'skipped'});return null;}
   const attempt=d.attempts+1;tx.set(ref,{...d,status:'sending',leaseUntil:time+60000,attempts:attempt});return {...d,tokens,attempt};
  });
  if(!job)return;
  try{
   // Generic notification, no sender, message text, album name or private route.
   const result=await messaging.sendEachForMulticast({tokens:job.tokens,notification:{title:'FERV',body:'Você tem uma nova atividade.'},data:{type:'ferv_activity'},android:{priority:'high',ttl:3600000,notification:{channelId:'ferv_activity',tag:'ferv_activity',visibility:'private'}}});
   const finished=[],invalid=[];let delivered=0;
   if(!Array.isArray(result.responses)||result.responses.length!==job.tokens.length)throw Error('Invalid FCM response');
   result.responses.forEach((r,i)=>{const id=sha(job.tokens[i]);if(r.success){finished.push(id);delivered++;}else if(['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(r.error?.code)){finished.push(id);invalid.push(id);}});
   await db.runTransaction(async tx=>{const s=await tx.get(ref),d=s.data();if(!d||d.attempts!==job.attempt||d.status!=='sending')return;
    const account=db.doc('chatV3PushAccounts/'+job.target),a=await tx.get(account),removable=[];
    for(const id of invalid){const tokenRef=db.doc('chatV3PushTokens/'+id),snapshot=await tx.get(tokenRef);if(snapshot.data()?.uid===job.target)removable.push({id,tokenRef});}
    for(const x of removable)tx.delete(x.tokenRef);
    if(removable.length)tx.set(account,{tokens:(a.data()?.tokens??[]).filter(id=>!removable.some(x=>x.id===id))});
    const total=(d.deliveredCount??0)+delivered;
    tx.set(ref,{...d,finishedTokens:[...new Set([...(d.finishedTokens??[]),...finished])],deliveredCount:total,status:finished.length===job.tokens.length?(total?'sent':'skipped'):'pending'});
   });
  }catch{await db.runTransaction(async tx=>{const s=await tx.get(ref),d=s.data();if(d?.attempts===job.attempt&&d.status==='sending')tx.set(ref,{...d,status:'pending'});});}
 }
 async function drain(){if(!messaging)return;const jobs=await db.collection('chatV3PushJobs').where('status','in',['pending','sending']).limit(20).get();for(const j of jobs.docs)await dispatch(j.id).catch(()=>{});}
 return {register,social,dispatch,drain};
}
module.exports={pushService,sha};
