'use strict';
// Vercel Functions adapter (Hobby plan, no continuous process).
// - Public routes are rewritten by vercel.json to /api/chat-v3?route=<name>.
// - Background drains run in bounded, throttled slices during normal requests
//   and once a day from Vercel Cron (Hobby allows one run per day).
const {loadConfig,createRuntime}=require('./config.cjs');
const {timingSafeEqual}=require('node:crypto');
const {later}=require('./http.cjs');
const ROUTES={warm:'/warm',issue:'/issue',execute:'/execute',call:'/call','push-register':'/push/register','push-social':'/push/social','moderation-list':'/moderation/list','moderation-review':'/moderation/review','moderation-privacy':'/moderation/privacy','privacy-delete-request':'/privacy/delete-request','discovery-nearby':'/discovery/nearby','album-counts':'/albums/counts'};
const SLICE_EVERY=60000,CRON_BUDGET=45000;
function createVercelAdapter({env=process.env,runtime=createRuntime,now=Date.now}={}){
 let handle=null,failed=false,lastSlice=-Infinity;
 function get(){
  if(handle||failed)return handle;
  try{handle=runtime(loadConfig(env));}
  catch(e){
   failed=true;
   // Never log raw values: JSON.parse messages can quote part of the credential.
   const why=e instanceof SyntaxError?'FERV_CHAT_V3_SERVICE_ACCOUNT_JSON is not valid JSON':e?.code==='MODULE_NOT_FOUND'?'dependency missing: '+String(e.message).split('\n')[0]:e instanceof Error&&/^(Chat V3 disabled|Firebase project ID required|Service account belongs|Only exact HTTPS origins)/.test(e.message)?e.message:'runtime init failed ('+(e?.code??e?.name??'unknown')+')';
   console.error('[chat-v3] startup refused: '+why);
  }
  return handle;
 }
 const json=(res,status,data)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(data));};
 async function slice(h){
  // Throttled per warm instance; each drain is bounded by its own page size.
  if(now()-lastSlice<SLICE_EVERY)return;lastSlice=now();
  await Promise.allSettled([h.drainPush(),h.drainCalls(),h.drainRetention(),h.drainDeletion()]);
 }
 async function api(req,res){
  const route=ROUTES[new URL(req.url??'/','http://x').searchParams.get('route')??''];
  const h=get();
  if(!h)return json(res,503,{error:'Chat V3 not enabled'});
  // Work before responding: Vercel may freeze the instance after the response ends.
  // Limpezas periódicas depois da resposta (waitUntil); sem isso, esperam antes, como antes.
  if(req.method==='POST'){const job=slice(h).catch(()=>{});if(!later(job))await job;}
  req.url=route??'/not-found';
  return h(req,res);
 }
 function authorizedCron(req){
  const secret=env.CRON_SECRET;
  if(typeof secret!=='string'||secret.length<16)return false;
  const got=Buffer.from(String(req.headers.authorization??'')),want=Buffer.from('Bearer '+secret);
  return got.length===want.length&&timingSafeEqual(got,want);
 }
 async function cron(req,res){
  if(!authorizedCron(req))return json(res,401,{error:'Unauthorized'});
  const h=get();
  if(!h)return json(res,503,{error:'Chat V3 not enabled'});
  // Repeat bounded drains within a time budget so deletion checkpoints advance.
  const start=now();let rounds=0;
  await Promise.allSettled([h.drainPush(),h.drainCalls()]);
  while(now()-start<CRON_BUDGET&&rounds<200){
   rounds++;
   const r=await Promise.allSettled([h.drainRetention(),h.drainDeletion()]);
   if(!r.some(x=>x.status==='fulfilled'&&x.value>0))break;
  }
  lastSlice=now();
  return json(res,200,{ok:true,rounds});
 }
 return {api,cron,ROUTES};
}
module.exports={createVercelAdapter,ROUTES};
