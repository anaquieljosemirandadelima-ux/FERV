'use strict';
const {randomUUID}=require('node:crypto');
const check=(c,m)=>{if(!c)throw Error(m);};
const id=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
const reportId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}:[A-Za-z0-9_-]{1,128}$/.test(s);
const exact=(p,k)=>check(p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).sort().join(',')===[...k].sort().join(','),'Invalid fields');
function moderation({auth,db,now=Date.now}){
 async function moderator(token,write=false){
  const claims=await auth.verifyIdToken(token,true);check(claims.fervModerator===true&&id(claims.uid),'Moderator required');
  // Check authoritative current role, not only a possibly cached ID token.
  const user=await auth.getUser(claims.uid);check(!user.disabled&&user.customClaims?.fervModerator===true,'Moderator required');
  const restriction=await db.doc('accountRestrictions/'+claims.uid).get();check(!restriction.exists,'Moderator account restricted');
  if(write)check(Number.isFinite(claims.auth_time)&&now()-claims.auth_time*1000<=300000&&claims.auth_time*1000<=now()+30000,'Recent authentication required');
  return claims.uid;
 }
 async function list(token,p){
  await moderator(token);exact(p,['after']);check(p.after===null||reportId(p.after),'Invalid cursor');
  let q=db.collection('reports').orderBy('__name__').limit(40);
  if(p.after)q=q.startAfter(p.after);
  const s=await q.get(),rows=[];
  for(const d of s.docs){
   const r=d.data();if(!reportId(d.id)||!id(r.from)||!id(r.to))continue;
   const review=await db.doc('moderationReviews/'+d.id).get(),v=review.data();
   rows.push({id:d.id,from:r.from,to:r.to,reason:r.reason,createdAt:r.createdAt?.toMillis?.()??0,decision:v?.decision??'pending',reviewedAt:v?.at??null});
  }
  return {rows,next:s.docs.length===40?s.docs.at(-1).id:null};
 }
 async function review(token,p){
  const actor=await moderator(token,true);exact(p,['reportId','decision','note']);
  check(reportId(p.reportId)&&['dismiss','suspend','reinstate'].includes(p.decision)&&typeof p.note==='string'&&p.note.trim().length>=5&&p.note.length<=300,'Invalid moderation decision');
  const auditId=randomUUID(),time=now();
  return db.runTransaction(async tx=>{
   const source=db.doc('reports/'+p.reportId),s=await tx.get(source),r=s.data();
   // A moderator cannot decide a report filed by or against their own account.
   check(r&&id(r.to)&&r.to!==actor&&r.from!==actor,'Report unavailable');
   // Re-check the actor at the write point to close the race with a concurrent suspension.
   const actorRestriction=await tx.get(db.doc('accountRestrictions/'+actor));check(!actorRestriction.exists,'Moderator account restricted');
   const ref=db.doc('moderationReviews/'+p.reportId),previous=await tx.get(ref),old=previous.data();
   const restriction=db.doc('accountRestrictions/'+r.to),snapshot=await tx.get(restriction),existing=snapshot.data();
   const profile=db.doc('profiles/'+r.to),target=await tx.get(profile),privacy=await tx.get(db.doc('privacyRequests/'+r.to));
   if(p.decision==='reinstate')check(old?.decision==='suspend'&&existing?.kind==='suspended'&&existing.reportId===p.reportId,'Restriction does not belong to this report');
   else {check(!old,'Report already reviewed');if(p.decision==='suspend')check(!existing&&target.exists,'Account already restricted or unavailable');}
   if(p.decision==='suspend'){
    tx.set(restriction,{kind:'suspended',reportId:p.reportId,createdAt:time});tx.update(profile,{visible:false});
    tx.delete(db.doc('discoveries/'+r.to));tx.delete(db.doc('presence/'+r.to));
   }else if(p.decision==='reinstate'){if(privacy.exists)tx.set(restriction,{kind:'deletion_requested',createdAt:time});else tx.delete(restriction);}
   const review={decision:p.decision,actor,at:time};
   tx.set(ref,review);
   tx.create(db.doc('moderationAudit/'+auditId),{reportId:p.reportId,target:r.to,actor,decision:p.decision,note:p.note.trim(),at:time,previous:old?.decision??null});
   return review;
  });
 }
 async function requestDeletion(token,p){
  const claims=await auth.verifyIdToken(token,true),uid=claims.uid;check(id(uid),'Authentication required');
  exact(p,['confirm']);check(p.confirm==='EXCLUIR','Explicit deletion request required');
  check(Number.isFinite(claims.auth_time)&&now()-claims.auth_time*1000<=300000&&claims.auth_time*1000<=now()+30000,'Recent authentication required');
  const time=now();
  return db.runTransaction(async tx=>{
   const account=await tx.get(db.doc('users/'+uid)),profile=db.doc('profiles/'+uid),pr=await tx.get(profile),restriction=db.doc('accountRestrictions/'+uid),old=await tx.get(restriction),request=db.doc('privacyRequests/'+uid),pending=await tx.get(request);
   check(account.exists,'Account unavailable');
   if(pending.exists){const v=pending.data();check(v.uid===uid&&['pending','processing','completed'].includes(v.state),'Invalid existing deletion request');
    if(v.state==='pending'&&!v.confirmed)tx.set(request,{...v,confirmed:true,nextAttemptAt:time,step:0});else check(v.confirmed===true,'Unconfirmed deletion');
    if(!old.exists)tx.create(restriction,{kind:'deletion_requested',createdAt:time});
    if(pr.exists)tx.update(profile,{visible:false});tx.delete(db.doc('discoveries/'+uid));tx.delete(db.doc('presence/'+uid));
    return {status:v.state==='completed'?'completed':'pending'};
   }
   // Suspended accounts can also request deletion; keep the existing suspension.
   tx.create(request,{uid,state:'pending',confirmed:true,createdAt:time,nextAttemptAt:time,step:0});
   if(!old.exists)tx.create(restriction,{kind:'deletion_requested',createdAt:time});
   if(pr.exists)tx.update(profile,{visible:false});tx.delete(db.doc('discoveries/'+uid));tx.delete(db.doc('presence/'+uid));
   return {status:'pending'};
  });
 }
 async function listPrivacy(token,p){
  await moderator(token);exact(p,['after']);check(p.after===null||id(p.after),'Invalid cursor');
  let q=db.collection('privacyRequests').orderBy('__name__').limit(40);if(p.after)q=q.startAfter(p.after);
  const s=await q.get();
  return {rows:s.docs.map(d=>({uid:d.id,state:d.data().state,createdAt:d.data().createdAt})),next:s.docs.length===40?s.docs.at(-1).id:null};
 }
 return {list,review,requestDeletion,listPrivacy};
}
module.exports={moderation};
