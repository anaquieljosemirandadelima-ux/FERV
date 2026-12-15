'use strict';
// HTTP adapter boundary checks: origin, gate, method, route, auth, content type, size, rate limit.
const assert=require('node:assert/strict'),{Readable}=require('node:stream'),{handler}=require('../../server/chat-v3/http.cjs');
function call(h,{method='POST',url='/issue',headers={},body='{}'}={}){
 const req=Readable.from([Buffer.from(body)]);Object.assign(req,{method,url,headers});
 return new Promise((resolve,reject)=>{const res={statusCode:0,headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v;},end(data){resolve({status:this.statusCode,headers:this.headers,body:data?JSON.parse(data):null});}};h(req,res).catch(reject);});
}
const authErr=()=>Object.assign(Error('bad token'),{code:'auth/id-token-expired'});
const rateLimit=async(_req,token)=>{if(token==='expired')throw authErr();if(token==='down')throw Error('firestore unavailable');return token!=='busy';};
const service={issue:async()=>{throw Error('internal detail must not leak');},execute:async()=>({ok:true})};
const origin='https://ferv.example';
(async()=>{
 assert.throws(()=>handler(service,{enabled:true}),/Rate limiter required/);
 const off=handler(service,{enabled:false,allowedOrigins:[origin]});
 assert.equal((await call(off,{headers:{authorization:'Bearer ok','content-type':'application/json'}})).status,503);
 const h=handler(service,{enabled:true,allowedOrigins:[origin],rateLimit});
 const ok={authorization:'Bearer ok','content-type':'application/json'};
 const bad=await call(h,{headers:{...ok,origin:'https://evil.example'}});assert.equal(bad.status,403);assert.equal(bad.headers['access-control-allow-origin'],undefined);
 const pre=await call(h,{method:'OPTIONS',headers:{origin}});assert.equal(pre.status,204);assert.equal(pre.headers['access-control-allow-origin'],origin);
 assert.equal((await call(h,{method:'GET',headers:ok})).status,405);
 assert.equal((await call(h,{url:'/admin',headers:ok})).status,404);
 assert.equal((await call(h,{headers:{'content-type':'application/json'}})).status,401);
 assert.equal((await call(h,{headers:{...ok,authorization:'Bearer expired'}})).status,401);
 assert.equal((await call(h,{headers:{...ok,authorization:'Bearer down'}})).status,503);
 assert.equal((await call(h,{headers:{...ok,'content-type':'text/plain'}})).status,415);
 assert.equal((await call(h,{headers:{...ok,authorization:'Bearer busy'}})).status,429);
 assert.equal((await call(h,{headers:ok,body:'x'.repeat(240001)})).status,413);
 const refused=await call(h,{headers:ok,body:'{"operation":"x"}'});assert.equal(refused.status,400);assert.deepEqual(refused.body,{error:'Request refused'});
 assert.equal((await call(h,{headers:ok,body:'not json'})).status,400);
 for(const url of ['/discovery/nearby','/moderation/list','/privacy/delete-request','/push/register'])assert.equal((await call(h,{url,headers:ok})).status,503,url);
 const r=await call(h,{url:'/execute',headers:ok});assert.equal(r.status,200);assert.equal(r.headers['cache-control'],'no-store');
 // /warm: sem login, só GET, devolve a hora do servidor e acorda o Firestore no máximo 1x por minuto.
 {let n=0;const {warmer}=require('../../server/chat-v3/admin-handler.cjs');const w=warmer({collection:()=>({doc:()=>({get:async()=>{n++;}})})});const hw=handler(service,{enabled:true,allowedOrigins:[origin],rateLimit,warm:w});
  const a=await call(hw,{method:'GET',url:'/warm'});assert.equal(a.status,200);assert.equal(typeof a.body.now,'number');await call(hw,{method:'GET',url:'/warm'});assert.equal(n,1);
  assert.equal((await call(hw,{method:'POST',url:'/warm',headers:ok})).status,404);}
 // Startup refuses a service account from another Firebase project before any network use.
 const {spawnSync}=require('node:child_process'),start=require('node:path').join(__dirname,'../../server/chat-v3/start.cjs');
 const env={...process.env,FERV_CHAT_V3_ENABLED:'true',FERV_FIREBASE_PROJECT_ID:'fervo-c7b72',FERV_CHAT_V3_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'other-project'})};
 const wrong=spawnSync(process.execPath,[start],{env,encoding:'utf8',timeout:20000});assert.notEqual(wrong.status,0);assert.match(wrong.stderr,/different Firebase project/);
 const gated=spawnSync(process.execPath,[start],{env:{...env,FERV_CHAT_V3_ENABLED:'false'},encoding:'utf8',timeout:20000});assert.notEqual(gated.status,0);assert.match(gated.stderr,/Chat V3 disabled/);
 console.log('PASS: exact origin, disabled gate, method/route allow-list, missing/expired token 401, content type, body limit, rate limit, generic errors, unavailable services fail closed, wrong-project credential and disabled gate refuse startup.');
})().catch(e=>{console.error(e);process.exitCode=1;});
