'use strict';
// Vercel adapter: route mapping, fail-closed gate, cron secret, bounded drains and throttling.
const assert=require('node:assert/strict'),{createVercelAdapter,ROUTES}=require('../../server/chat-v3/vercel.cjs'),{readFileSync}=require('node:fs'),path=require('node:path');
const res=()=>{const r={statusCode:0,headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v;},end(d){this.body=d?JSON.parse(d):null;}};return r;};
let t=1000;const now=()=>t;
function fakeHandle(){const calls={push:0,calls:0,retention:0,deletion:0,seen:[]};let left={retention:2,deletion:3};
 const h=async(req,r)=>{calls.seen.push(req.url);r.statusCode=200;r.end('{}');};
 h.drainPush=async()=>{calls.push++;};h.drainCalls=async()=>{calls.calls++;};
 h.drainRetention=async()=>{calls.retention++;t+=10;return left.retention-->0?5:0;};h.drainDeletion=async()=>{calls.deletion++;return left.deletion-->0?1:0;};
 return {h,calls};}
(async()=>{
 // vercel.json rewrites every public relay route to the function before the SPA fallback.
 const v=JSON.parse(readFileSync(path.join(__dirname,'../../vercel.json'),'utf8'));
 for(const [k,p] of Object.entries(ROUTES))assert.ok(v.rewrites.findIndex(r=>r.source===p&&r.destination==='/api/chat-v3?route='+k)>=0,p);
 assert.equal(v.rewrites.at(-1).destination,'/index.html');
 assert.ok(v.crons.every(c=>/^\d+ \d+ \* \* \*$/.test(c.schedule)),'Hobby cron must be at most daily');
 // Disabled gate or bad configuration fails closed without loading Firebase Admin.
 let loaded=0;const off=createVercelAdapter({env:{FERV_CHAT_V3_ENABLED:'false'},runtime:()=>{loaded++;},now});
 let r=res();await off.api({method:'POST',url:'/api/chat-v3?route=issue',headers:{}},r);assert.equal(r.statusCode,503);assert.equal(loaded,0);
 const wrong=createVercelAdapter({env:{FERV_CHAT_V3_ENABLED:'true',FERV_FIREBASE_PROJECT_ID:'fervo-c7b72',FERV_CHAT_V3_SERVICE_ACCOUNT_JSON:'{"project_id":"other"}'},runtime:()=>{loaded++;},now});
 r=res();await wrong.api({method:'POST',url:'/api/chat-v3?route=issue',headers:{}},r);assert.equal(r.statusCode,503);assert.equal(loaded,0);
 // Enabled: route mapping and unknown routes.
 const env={FERV_CHAT_V3_ENABLED:'true',FERV_FIREBASE_PROJECT_ID:'fervo-c7b72',CRON_SECRET:'0123456789abcdef0123'};
 const {h,calls}=fakeHandle();const a=createVercelAdapter({env,runtime:()=>h,now});
 for(const [k,p] of Object.entries(ROUTES)){r=res();await a.api({method:'POST',url:'/api/chat-v3?route='+k,headers:{}},r);assert.equal(calls.seen.at(-1),p);}
 r=res();await a.api({method:'POST',url:'/api/chat-v3?route=admin',headers:{}},r);assert.equal(calls.seen.at(-1),'/not-found');
 // Request-time drain slices are throttled per instance.
 assert.equal(calls.push,1);t+=60001;r=res();await a.api({method:'POST',url:'/api/chat-v3?route=issue',headers:{}},r);assert.equal(calls.push,2);
 // Cron requires the exact bearer secret; short or missing secrets refuse.
 for(const auth of [undefined,'Bearer wrong','Bearer 0123456789abcdef012']){r=res();await a.cron({headers:{authorization:auth}},r);assert.equal(r.statusCode,401);}
 r=res();await createVercelAdapter({env:{...env,CRON_SECRET:'short'},runtime:()=>h,now}).cron({headers:{authorization:'Bearer short'}},r);assert.equal(r.statusCode,401);
 // Fresh instance: deletion has 3 pending steps, retention 2 pages; cron repeats until both report no work.
 const fresh=fakeHandle(),c=createVercelAdapter({env,runtime:()=>fresh.h,now});
 r=res();await c.cron({headers:{authorization:'Bearer '+env.CRON_SECRET}},r);
 assert.equal(r.statusCode,200);assert.equal(fresh.calls.push,1);assert.equal(fresh.calls.calls,1);assert.equal(r.body.rounds,4);assert.equal(fresh.calls.deletion,4);
 console.log('PASS: Vercel rewrites, fail-closed gate, route allow-list, throttled request drains, cron secret, bounded repeat until no work.');
})().catch(e=>{console.error(e);process.exitCode=1;});
