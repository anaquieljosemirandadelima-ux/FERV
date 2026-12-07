'use strict';
// Vercel function entry points against real Auth and Firestore emulators (no production access).
const assert=require('node:assert/strict'),{Readable}=require('node:stream');
const env={FERV_CHAT_V3_ENABLED:'true',FERV_FIREBASE_PROJECT_ID:process.env.GCLOUD_PROJECT||'demo-ferv-vercel',FERV_CHAT_V3_ALLOWED_ORIGINS:'https://ferv.example',CRON_SECRET:'emulator-cron-secret-0123'};
Object.assign(process.env,env);
const api=require('../../api/chat-v3.js'),cron=require('../../api/chat-v3-cron.js');
function call(fn,{method='POST',url,headers={},body='{}'}){
 const req=Readable.from([Buffer.from(body)]);Object.assign(req,{method,url,headers});
 return new Promise((resolve,reject)=>{const res={statusCode:0,headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v;},end(d){resolve({status:this.statusCode,body:d?JSON.parse(d):null});}};Promise.resolve(fn(req,res)).catch(reject);});
}
(async()=>{
 const host=process.env.FIREBASE_AUTH_EMULATOR_HOST;assert.ok(host&&process.env.FIRESTORE_EMULATOR_HOST,'emulators required');
 const signup=await fetch('http://'+host+'/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'synthetic@example.com',password:'synthetic-only',returnSecureToken:true})});
 const {idToken}=await signup.json();assert.ok(idToken);
 const json={'content-type':'application/json'};
 assert.equal((await call(api,{url:'/api/chat-v3?route=discovery-nearby',headers:json})).status,401);
 assert.equal((await call(api,{url:'/api/chat-v3?route=discovery-nearby',headers:{...json,authorization:'Bearer forged.token.value'}})).status,401);
 assert.equal((await call(api,{url:'/api/chat-v3?route=discovery-nearby',headers:{...json,authorization:'Bearer '+idToken,origin:'https://evil.example'}})).status,403);
 // Authenticated but without a registered account: refused generically, never 200.
 const refused=await call(api,{url:'/api/chat-v3?route=discovery-nearby',headers:{...json,authorization:'Bearer '+idToken,origin:'https://ferv.example'},body:'{"radius":10}'});
 assert.ok([400,429].includes(refused.status),'status '+refused.status);
 assert.equal((await call(api,{url:'/api/chat-v3?route=unknown',headers:{...json,authorization:'Bearer '+idToken}})).status,404);
 assert.equal((await call(cron,{method:'GET',url:'/api/chat-v3-cron',headers:{}})).status,401);
 const ok=await call(cron,{method:'GET',url:'/api/chat-v3-cron',headers:{authorization:'Bearer '+env.CRON_SECRET}});
 assert.equal(ok.status,200);assert.ok(ok.body.rounds>=1);
 console.log('PASS: Vercel functions with real Auth/Firestore emulators: missing/forged token 401, foreign origin 403, unregistered account refused, unknown route 404, cron secret enforced and drains run.');
 process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
