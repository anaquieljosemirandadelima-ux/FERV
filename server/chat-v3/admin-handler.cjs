'use strict';
const {authority,adminStore}=require('./authority.cjs');
const {handler}=require('./http.cjs');
const {pushService}=require('./push.cjs');
const {moderation}=require('./moderation.cjs');
const {drainCalls}=require('./calls.cjs');
const {deletionWorker}=require('./deletion.cjs');
const {drainRetention}=require('./retention.cjs');
const {discoveryService}=require('./discovery.cjs');
// Explicit deploy-time Firebase Admin instances. No browser credentials.
function createAdminHandler({auth,db,messaging,enabled=false,allowedOrigins=[],deletionEnabled=false}){
 const service=authority({auth,store:adminStore(db)});
 async function rateLimit(_req,token){
  const claims=await auth.verifyIdToken(token,true);
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(claims.uid))return false;
  const ref=db.doc('chatV3Limits/'+claims.uid);
  const windowStart=Math.floor(Date.now()/60000)*60000;
  return db.runTransaction(async tx=>{
   const snap=await tx.get(ref),old=snap.data();
   const count=old?.windowStart===windowStart?old.count:0;
   if(!Number.isSafeInteger(count)||count<0||count>=240)return false;
   tx.set(ref,{windowStart,count:count+1});return true;
  });
 }
 const push=pushService({auth,db,messaging}),handle=handler(service,{enabled,allowedOrigins,rateLimit,push,moderation:moderation({auth,db}),discovery:discoveryService({auth,db})});
 const deletion=deletionWorker({auth,db,enabled:enabled&&deletionEnabled});handle.drainDeletion=()=>deletion.drain();
 handle.drainPush=()=>push.drain();handle.drainCalls=()=>drainCalls(db);handle.drainRetention=()=>enabled?drainRetention(db):Promise.resolve(0);return handle;
}
module.exports={createAdminHandler};
