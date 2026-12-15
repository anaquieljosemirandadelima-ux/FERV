'use strict';
const {authority,adminStore}=require('./authority.cjs');
const {handler}=require('./http.cjs');
const {pushService}=require('./push.cjs');
const {moderation}=require('./moderation.cjs');
const {drainCalls}=require('./calls.cjs');
const {deletionWorker}=require('./deletion.cjs');
const {drainRetention}=require('./retention.cjs');
const {discoveryService}=require('./discovery.cjs');
const {albumService}=require('./albums.cjs');
// Explicit deploy-time Firebase Admin instances. No browser credentials.
// Cada pedido conferia o token do Firebase duas vezes, com consulta de revogação na rede.
// Guarda o resultado por 60 s nesta instância (só sucessos): login revogado deixa de valer em até 1 minuto.
function cachedAuth(auth,ttl=60000,max=1000){
 const memo=new Map();
 return new Proxy(auth,{get(target,prop){
  if(prop!=='verifyIdToken')return typeof target[prop]==='function'?target[prop].bind(target):target[prop];
  return (token,checkRevoked)=>{
   const key=(checkRevoked?'r:':'n:')+token,hit=memo.get(key),time=Date.now();
   if(hit&&hit.until>time)return hit.claims;
   const claims=target.verifyIdToken(token,checkRevoked);
   memo.set(key,{until:time+ttl,claims});if(memo.size>max)memo.delete(memo.keys().next().value);
   claims.catch(()=>memo.delete(key));return claims;
  };
 }});
}
function createAdminHandler({auth:rawAuth,db,messaging,enabled=false,allowedOrigins=[],deletionEnabled=false}){
 const auth=cachedAuth(rawAuth);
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
 const push=pushService({auth,db,messaging}),handle=handler(service,{enabled,allowedOrigins,rateLimit,push,moderation:moderation({auth,db}),discovery:discoveryService({auth,db}),albums:albumService({auth,db}),warm:warmer(db)});
 const deletion=deletionWorker({auth,db,enabled:enabled&&deletionEnabled});handle.drainDeletion=()=>deletion.drain();
 handle.drainPush=()=>push.drain();handle.drainCalls=()=>drainCalls(db);handle.drainRetention=()=>enabled?drainRetention(db):Promise.resolve(0);return handle;
}
// Acorda a instância: abre a conexão com o Firestore e pega o token do Google antes da 1ª mensagem.
// No máximo 1 leitura por minuto por instância, mesmo se chamarem muito.
function warmer(db){let last=0,running=null;return async()=>{if(Date.now()-last<60000)return;last=Date.now();running=running??db.collection('chatV3Limits').doc('warm').get().catch(()=>{}).finally(()=>{running=null;});await running;};}
module.exports={createAdminHandler,warmer};
