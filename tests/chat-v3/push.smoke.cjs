'use strict';
const assert=require('node:assert/strict');
const {pushService,sha}=require('../../server/chat-v3/push.cjs');
let clock=1700000000000,rows=new Map([['users/ana',{}],['users/bia',{}]]),calls=[],fail=false,partial=false;
const snap=(map,path)=>({id:path.split('/').at(-1),exists:map.has(path),data:()=>map.get(path)});
const db={doc:path=>({path,update:async fields=>rows.set(path,{...rows.get(path),...fields})}),runTransaction:async fn=>{
 const staged=new Map(rows);let wrote=false;
 const tx={get:async r=>{assert.equal(wrote,false,'Firestore reads must precede writes');return snap(staged,r.path);},set:(r,v)=>{wrote=true;staged.set(r.path,v);},create:(r,v)=>{wrote=true;assert.ok(!staged.has(r.path));staged.set(r.path,v);},delete:r=>{wrote=true;staged.delete(r.path);}};
 const result=await fn(tx);rows=staged;return result;
}};
const auth={verifyIdToken:async(t,revoked)=>{assert.equal(revoked,true);if(!['ana','bia'].includes(t))throw Error('Auth');return {uid:t};}};
const messaging={sendEachForMulticast:async payload=>{calls.push(payload);if(fail)throw Error('network');const responses=payload.tokens.map((token,i)=>partial&&i===1?{success:false,error:{code:'messaging/server-unavailable'}}:{success:true});return {successCount:responses.filter(x=>x.success).length,responses};}};
const service=pushService({auth,db,messaging,now:()=>clock});
const token='fcm:device-token-12345678901234567890';
async function run(){
 await assert.rejects(service.register('anonymous',{token,enabled:true}));
 await service.register('ana',{token,enabled:true});
 await service.register('bia',{token,enabled:true});
 assert.equal(rows.get('chatV3PushAccounts/ana').tokens.length,0);
 assert.equal(rows.get('chatV3PushTokens/'+sha(token)).uid,'bia');
 rows.set('likes/ana:bia',{from:'ana',to:'bia',createdAt:{toMillis:()=>clock}});
 await assert.rejects(service.social('bia',{kind:'like',id:'ana:bia'}));
 await service.social('ana',{kind:'like',id:'ana:bia'});await service.social('ana',{kind:'like',id:'ana:bia'});
 assert.equal(calls.length,1);assert.equal(calls[0].notification.body,'Você tem uma nova atividade.');
 assert.deepEqual(calls[0].data,{type:'ferv_activity'});assert.ok(!JSON.stringify(calls[0]).includes('ana:bia'));
 assert.ok(rows.has('users/bia/activity/like:ana:bia:'+clock));
 function job(id){rows.set('chatV3PushJobs/'+id,{target:'bia',actor:'ana',requestId:'ana:bia',kind:'message',status:'pending',createdAt:clock,attempts:0});}
 job('muted');rows.set('users/bia/conversationPreferences/ana:bia',{muted:true});await service.dispatch('muted');assert.equal(calls.length,1);assert.equal(rows.get('chatV3PushJobs/muted').status,'skipped');
 rows.delete('users/bia/conversationPreferences/ana:bia');job('blocked');rows.set('users/bia/blocks/ana',{});await service.dispatch('blocked');assert.equal(calls.length,1);rows.delete('users/bia/blocks/ana');
 job('retry');fail=true;await service.dispatch('retry');assert.equal(rows.get('chatV3PushJobs/retry').status,'pending');fail=false;await service.dispatch('retry');assert.equal(rows.get('chatV3PushJobs/retry').status,'sent');
 const second='fcm:second-device-12345678901234567890';await service.register('bia',{token:second,enabled:true});job('partial');partial=true;await service.dispatch('partial');assert.equal(rows.get('chatV3PushJobs/partial').status,'pending');partial=false;await service.dispatch('partial');assert.deepEqual(calls.at(-1).tokens,[second]);assert.equal(rows.get('chatV3PushJobs/partial').status,'sent');await service.register('bia',{token:second,enabled:false});
 await service.register('bia',{token,enabled:false});assert.equal(rows.has('chatV3PushTokens/'+sha(token)),false);job('disabled');await service.dispatch('disabled');assert.equal(rows.get('chatV3PushJobs/disabled').status,'skipped');
 console.log('PASS: FCM provider mock, authenticated registration, account switch, event idempotency, generic payload, mute/block, retry, opt-out.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
