'use strict';
// Operational expiry only. Do not purge reports, moderation audits, or local histories.
const PAGE=10;
async function expireMedia(db,ref,time){
 const p=ref.path.split('/');if(p.length!==4||p[0]!=='chatV3Media'||p[2]!=='items')return false;
 const quota=db.doc(p.slice(0,2).join('/'));
 return db.runTransaction(async tx=>{
  const s=await tx.get(ref),m=s.data(),q=await tx.get(quota),v=q.data();
  if(!m)return false;
  const expiry=m.complete?m.expiresAt:m.uploadUntil;
  if(!Number.isSafeInteger(expiry)||expiry>time)return false;
  if(!Number.isSafeInteger(m.chunks)||m.chunks<1||m.chunks>44||!Number.isSafeInteger(m.bytes)||m.bytes<=0)throw Error('Invalid expired media metadata');
  for(let i=0;i<m.chunks;i++)tx.delete(db.doc(ref.path+'/chunks/'+i));tx.delete(ref);
  if(v){const recorded=(v.items??[]).some(x=>x.id===ref.id);tx.set(quota,{...v,used:Math.max(0,(v.used??0)-(recorded?m.bytes:0)),items:(v.items??[]).filter(x=>x.id!==ref.id)});}
  return true;
 });
}
async function expireSignal(db,ref,time){
 if(!/^chatV3P2P\/[^/]+\/sessions\/[^/]+$/.test(ref.path))return false;
 return db.runTransaction(async tx=>{const s=await tx.get(ref),v=s.data();if(!v||!Number.isSafeInteger(v.expiresAt)||v.expiresAt>time)return false;tx.delete(ref);return true;});
}
async function expireToken(db,ref,time){
 if(!/^chatV3PushTokens\/[^/]+$/.test(ref.path))return false;
 return db.runTransaction(async tx=>{
  const s=await tx.get(ref),v=s.data();if(!v||!Number.isSafeInteger(v.expiresAt)||v.expiresAt>time||! /^[A-Za-z0-9_-]{1,128}$/.test(v.uid))return false;
  const owner=db.doc('chatV3PushAccounts/'+v.uid),a=await tx.get(owner);tx.delete(ref);
  if(a.exists)tx.set(owner,{...a.data(),tokens:(a.data().tokens??[]).filter(id=>id!==ref.id)});return true;
 });
}
// Push events are only deliverable for 24 h; dispatch skips older jobs. Remove finished
// or abandoned job metadata after 48 h so the outbox does not grow indefinitely.
const PUSH_JOB_AGE=2*86400000;
async function expirePushJob(db,ref,time){
 if(!/^chatV3PushJobs\/[^/]+$/.test(ref.path))return false;
 return db.runTransaction(async tx=>{
  const s=await tx.get(ref),v=s.data();
  if(!v||!Number.isSafeInteger(v.createdAt)||v.createdAt>time-PUSH_JOB_AGE)return false;
  if(v.status==='sending'&&Number.isSafeInteger(v.leaseUntil)&&v.leaseUntil>time)return false;
  tx.delete(ref);return true;
 });
}
// Existing visibility/presence windows also bound persisted location metadata.
// Presença guarda só o horário (sem local): fica 30 dias para o "visto por último" não sumir depois de 5 minutos.
const transientWindows={discoveries:{field:'updatedAt',age:86400000},presence:{field:'activeAt',age:30*86400000},statuses:{field:'updatedAt',age:86400000}};
async function expireTransient(db,ref,time){
 const [name,uid,...rest]=ref.path.split('/'),rule=transientWindows[name];
 if(!rule||!uid||rest.length)return false;
 return db.runTransaction(async tx=>{
  const snap=await tx.get(ref),value=snap.data(),at=value?.[rule.field]?.toMillis?.();
  if(!Number.isFinite(at)||at>time-rule.age)return false;
  tx.delete(ref);return true;
 });
}
// Perfil: status 24 h (statuses/{uid}/statusItems/{slot} e o índice statuses/{uid}) e "quem viu seu perfil"
// (users/{uid}/profileViews/{id}, 7 dias). As regras já escondem o que passou do prazo; aqui o dado é apagado.
const groupWindows={statusItems:{field:'createdAt',age:86400000,path:/^statuses\/[^/]+\/statusItems\/[^/]+$/},profileViews:{field:'at',age:7*86400000,path:/^users\/[^/]+\/profileViews\/[^/]+$/}};
async function expireGroup(db,ref,time){
 const name=ref.parent.id,rule=groupWindows[name];
 if(!rule||!rule.path.test(ref.path))return false;
 return db.runTransaction(async tx=>{
  const snap=await tx.get(ref),at=snap.data()?.[rule.field]?.toMillis?.();
  if(!Number.isFinite(at)||at>time-rule.age)return false;
  tx.delete(ref);return true;
 });
}
async function drainRetention(db,time=Date.now()){
 const q=[['media',db.collectionGroup('items').where('cleanupAt','<=',time),expireMedia],['p2p',db.collectionGroup('sessions').where('expiresAt','<=',time),expireSignal],['tokens',db.collection('chatV3PushTokens').where('expiresAt','<=',time),expireToken],['pushJobs',db.collection('chatV3PushJobs').where('createdAt','<=',time-PUSH_JOB_AGE),expirePushJob]];
 for(const [name,rule] of Object.entries(transientWindows))q.push([name,db.collection(name).where(rule.field,'<=',new Date(time-rule.age)),expireTransient]);
 for(const [name,rule] of Object.entries(groupWindows))q.push([name,db.collectionGroup(name).where(rule.field,'<=',new Date(time-rule.age)),expireGroup]);
 // Returns how many expired records were removed, so callers can repeat within a budget.
 let removed=0;
 for(const [,query,fn] of q){const s=await query.limit(PAGE).get();for(const d of s.docs)if(await fn(db,d.ref,time))removed++;}
 return removed;
}
module.exports={expireMedia,expireSignal,expireToken,expirePushJob,expireTransient,expireGroup,drainRetention,PUSH_JOB_AGE};
