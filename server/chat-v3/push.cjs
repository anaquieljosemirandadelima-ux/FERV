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
  const source=db.doc((p.kind==='like'?'likes':'requests')+'/'+p.id),jobId=sha(p.kind+':'+p.id);
  await db.runTransaction(async tx=>{
   const s=await tx.get(source),d=s.data();if(!d)throw Error('Event unavailable');
   const accepted=p.kind==='accepted',actor=accepted?d.to:d.from,target=accepted?d.from:d.to;
   if(actor!==uid||(p.kind==='request'&&d.status!=='pending')||(accepted&&d.status!=='accepted'))throw Error('Event unavailable');
   const a=await tx.get(db.doc('users/'+actor+'/blocks/'+target)),b=await tx.get(db.doc('users/'+target+'/blocks/'+actor)),j=db.doc('chatV3PushJobs/'+jobId),old=await tx.get(j);
   if(a.exists||b.exists||old.exists)return;
   tx.create(j,{target,actor,requestId:null,kind:p.kind,status:'pending',createdAt:now(),attempts:0});
  });await dispatch(jobId);return {ok:true};
 }
 async function dispatch(id){
  if(!messaging)return;
  const ref=db.doc('chatV3PushJobs/'+id);
  const job=await db.runTransaction(async tx=>{
   const s=await tx.get(ref),d=s.data(),time=now();
   if(!d||d.status==='sent'||d.status==='skipped'||d.createdAt+86400000<time||d.attempts>=3||(d.status==='sending'&&d.leaseUntil>time))return null;
   const a=await tx.get(db.doc('users/'+d.actor+'/blocks/'+d.target)),b=await tx.get(db.doc('users/'+d.target+'/blocks/'+d.actor));
   const prefs=d.requestId?await tx.get(db.doc('users/'+d.target+'/conversationPreferences/'+d.requestId)):null;
   const account=await tx.get(db.doc('chatV3PushAccounts/'+d.target));
   const tokens=[];for(const t of account.data()?.tokens??[]){const s=await tx.get(db.doc('chatV3PushTokens/'+t)),v=s.data();if(v?.uid===d.target&&v.expiresAt>time)tokens.push(v.token);}
   if(a.exists||b.exists||prefs?.data()?.muted||!tokens.length){tx.set(ref,{...d,status:'skipped'});return null;}
   tx.set(ref,{...d,status:'sending',leaseUntil:time+60000,attempts:d.attempts+1});return {...d,tokens};
  });
  if(!job)return;
  try{
   // Generic notification, no sender, message text, album name or private route.
   const result=await messaging.sendEachForMulticast({tokens:job.tokens,notification:{title:'FERV',body:'Você tem uma nova atividade.'},data:{type:'ferv_activity'},android:{priority:'high',ttl:3600000,notification:{channelId:'ferv_activity',tag:'ferv_activity',visibility:'private'}}});
   await ref.update({status:result.successCount>0?'sent':'pending'});
  }catch{await ref.update({status:'pending'});}
 }
 return {register,social,dispatch};
}
module.exports={pushService,sha};
