'use strict';
const assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const requireAdmin=createRequire(require('node:path').resolve('server/chat-v3/package.json'));
const {initializeApp,deleteApp}=requireAdmin('firebase-admin/app');
const {getAuth}=requireAdmin('firebase-admin/auth');
const {getFirestore}=requireAdmin('firebase-admin/firestore');
const {deletionWorker,scans,rootNames}=require('../../server/chat-v3/deletion.cjs');
const {expireMedia,expireSignal,expireToken,expirePushJob,drainRetention,PUSH_JOB_AGE}=require('../../server/chat-v3/retention.cjs');
// Fail closed: no actual project or remote service can be used in this test.
for(const key of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])assert.match(process.env[key]??'',/^(127\.0\.0\.1|localhost):\d+$/);
const app=initializeApp({projectId:'demo-ferv-deletion'}),db=getFirestore(app),auth=getAuth(app);
const a='synthetic-deletion-a',b='synthetic-deletion-b',c='synthetic-deletion-c';
const put=(p,d)=>db.doc(p).set(d);
(async()=>{
 await auth.createUser({uid:a,email:'synthetic-a@example.invalid'});
 await auth.createUser({uid:b,email:'synthetic-b@example.invalid'});
 const now=Date.now();
 await Promise.all([
 put('privacyRequests/'+a,{uid:a,state:'pending',confirmed:true,nextAttemptAt:now,step:0}),
 put('accountRestrictions/'+a,{kind:'deletion_requested'}),
 put('users/'+a,{email:'synthetic-a@example.invalid'}),put('users/'+b,{email:'synthetic-b@example.invalid'}),
 put('profiles/'+a,{visible:false}),put('profiles/'+b,{visible:true}),
 put('users/'+a+'/favorites/'+b,{createdAt:now}),
 put('requests/'+a+':'+b,{from:a,to:b,status:'accepted'}),
 put('requests/'+a+':'+b+'/messages/x',{ciphertext:'synthetic'}),
 put('chatV3Accounts/'+b+'/devices/device',{pendingInbox:[{messageId:'a'},{messageId:'c'}]}),
 put('chatV3Accounts/'+b+'/devices/device/inbox/a',{senderUid:a}),
 put('chatV3Accounts/'+b+'/devices/device/inbox/c',{senderUid:c}),
 put('chatV3Media/'+b,{used:100,items:[{id:'a',bytes:50},{id:'c',bytes:50}]}),
 put('chatV3Media/'+b+'/items/a',{targetUid:a,chunks:1,bytes:50}),
 put('chatV3Media/'+b+'/items/a/chunks/0',{data:'synthetic'}),
 put('chatV3Media/'+b+'/items/orphan',{targetUid:a,chunks:1,bytes:50}),
 put('chatV3Media/'+b+'/items/c',{targetUid:c,chunks:1,bytes:50}),
 put('users/'+b+'/activity/a',{actor:a}),put('users/'+b+'/activity/c',{actor:c}),
 put('reports/'+b+':'+a,{from:b,to:a})
 ]);
 const worker=deletionWorker({db,auth,enabled:true});
 for(let i=0;i<120;i++){if((await db.doc('privacyRequests/'+a).get()).data().state==='completed')break;assert.equal(await worker.run(a),true,'deletion checkpoint '+(await db.doc('privacyRequests/'+a).get()).data().step);}
 assert.equal((await db.doc('privacyRequests/'+a).get()).data().state,'completed');
 await assert.rejects(auth.getUser(a),e=>e.code==='auth/user-not-found');
 assert.equal((await auth.getUser(b)).uid,b);
 for(const path of ['users/'+a,'users/'+a+'/favorites/'+b,'profiles/'+a,'requests/'+a+':'+b,'requests/'+a+':'+b+'/messages/x','chatV3Accounts/'+b+'/devices/device/inbox/a','chatV3Media/'+b+'/items/a/chunks/0','users/'+b+'/activity/a'])assert.equal((await db.doc(path).get()).exists,false,path);
 for(const path of ['users/'+b,'profiles/'+b,'chatV3Accounts/'+b+'/devices/device/inbox/c','chatV3Media/'+b+'/items/c','users/'+b+'/activity/c','accountRestrictions/'+a,'reports/'+b+':'+a])assert.equal((await db.doc(path).get()).exists,true,path);
 assert.equal((await db.doc('chatV3Media/'+b).get()).data().used,50);
 assert.deepEqual((await db.doc('chatV3Accounts/'+b+'/devices/device').get()).data().pendingInbox,[{messageId:'c'}]);
 const expired=Date.now()-1000,future=Date.now()+600000;
 await Promise.all([put('chatV3Media/'+c,{used:150,items:[{id:'old',bytes:50},{id:'keep',bytes:50},{id:'upload',bytes:50}]}),put('chatV3Media/'+c+'/items/old',{complete:true,expiresAt:expired,cleanupAt:expired,chunks:1,bytes:50}),put('chatV3Media/'+c+'/items/old/chunks/0',{data:'old'}),put('chatV3Media/'+c+'/items/keep',{complete:true,expiresAt:null,cleanupAt:null,chunks:1,bytes:50}),put('chatV3Media/'+c+'/items/upload',{complete:false,expiresAt:future,uploadUntil:expired,cleanupAt:expired,chunks:1,bytes:50}),put('chatV3P2P/'+c+'/sessions/old',{expiresAt:expired,offer:'old'}),put('chatV3P2P/'+c+'/sessions/live',{expiresAt:future,offer:'live'}),put('chatV3PushAccounts/'+c,{tokens:['expired','live']}),put('chatV3PushTokens/expired',{uid:c,expiresAt:expired}),put('chatV3PushTokens/live',{uid:c,expiresAt:future})]);
 await Promise.all([
 put('discoveries/expired',{geohash:'7pk3x',updatedAt:new Date(now-86400001)}),
 put('discoveries/live',{geohash:'7pk3x',updatedAt:new Date(now)}),
 put('presence/expired',{visible:true,activeAt:new Date(now-30*86400000-1)}),
 put('presence/live',{visible:true,activeAt:new Date(now)}),
 put('chatV3PushJobs/oldsent',{status:'sent',createdAt:now-PUSH_JOB_AGE-1,actor:'x',target:'y'}),
 put('chatV3PushJobs/oldpending',{status:'pending',createdAt:now-PUSH_JOB_AGE-1,actor:'x',target:'y'}),
 put('chatV3PushJobs/recent',{status:'sent',createdAt:now,actor:'x',target:'y'}),
 put('chatV3PushJobs/leased',{status:'sending',createdAt:now-PUSH_JOB_AGE-1,leaseUntil:now+600000,actor:'x',target:'y'})
 ]);
 await drainRetention(db,Date.now());
 for(const p of ['discoveries/expired','presence/expired'])assert.equal((await db.doc(p).get()).exists,false,p);
 for(const p of ['discoveries/live','presence/live','chatV3PushJobs/recent','chatV3PushJobs/leased'])assert.equal((await db.doc(p).get()).exists,true,p);
 for(const p of ['chatV3PushJobs/oldsent','chatV3PushJobs/oldpending'])assert.equal((await db.doc(p).get()).exists,false,p);
 assert.equal(await expirePushJob(db,db.doc('chatV3PushJobs/recent'),Date.now()),false);
 assert.equal(await expirePushJob(db,db.doc('chatV3PushTokens/live'),Date.now()),false);
 assert.equal((await db.doc('chatV3Media/'+c).get()).data().used,50);
 assert.equal((await db.doc('chatV3Media/'+c+'/items/old/chunks/0').get()).exists,false);
 assert.equal((await db.doc('chatV3Media/'+c+'/items/upload').get()).exists,false);
 assert.equal((await db.doc('chatV3Media/'+c+'/items/keep').get()).exists,true);
 assert.equal((await db.doc('chatV3P2P/'+c+'/sessions/old').get()).exists,false);
 assert.equal((await db.doc('chatV3P2P/'+c+'/sessions/live').get()).exists,true);
 assert.equal((await db.doc('chatV3PushTokens/expired').get()).exists,false);
 assert.deepEqual((await db.doc('chatV3PushAccounts/'+c).get()).data().tokens,['live']);
 assert.equal(await expireMedia(db,db.doc('chatV3Media/'+c+'/items/keep'),Date.now()),false);
 assert.equal(await expireSignal(db,db.doc('chatV3P2P/'+c+'/sessions/live'),Date.now()),false);
 assert.equal(await expireToken(db,db.doc('chatV3PushTokens/live'),Date.now()),false);
 console.log('PASS: operational retention, expired upload and ciphertext cleanup, quota adjustment, active album/signal/token preservation, finished push job expiry.');
 console.log('PASS: real Firebase Auth and Firestore emulators, recursive purge, related transport, retained third-party data, auth deletion.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await db.terminate();await deleteApp(app);});
