'use strict';
const assert=require('node:assert/strict'),{deletionWorker,scans,rootNames}=require('../../server/chat-v3/deletion.cjs');
const A='ana',B='bia',C='carla';let time=1700000000000,authDeleted=[],failAuth=true;
const initial={
 'privacyRequests/ana':{uid:A,state:'pending',confirmed:true,step:0,nextAttemptAt:time},
 'privacyRequests/bia':{uid:B,state:'pending',confirmed:false,step:0,nextAttemptAt:time},
 'accountRestrictions/ana':{kind:'deletion_requested'},'accountRestrictions/bia':{kind:'suspended'},
 'users/ana':{email:'synthetic-a'},'users/bia':{email:'synthetic-b'},'users/carla':{email:'synthetic-c'},
 'profiles/ana':{visible:false},'profiles/bia':{visible:true},
 'users/ana/favorites/bia':{createdAt:1},
 'users/bia/activity/message-a':{actor:A},'users/bia/activity/message-c':{actor:C},
 'users/bia/conversationPreferences/ana:bia':{muted:true},
 'likes/ana:bia':{from:A,to:B},'likes/bia:carla':{from:B,to:C},
 'requests/ana:bia':{from:A,to:B,status:'accepted'},'requests/ana:bia/messages/1':{ciphertext:'old'},
 'requests/bia:carla':{from:B,to:C,status:'accepted'},
 'albums/owned-a':{owner:A},'albums/owned-b':{owner:B},
 'albumShares/bia:owned-b:ana':{owner:B,viewer:A,albumId:'owned-b'},
 'chatV3Accounts/ana':{activeCount:1},'chatV3Accounts/ana/devices/a':{active:true},
 'chatV3Accounts/bia/devices/b':{active:true,pendingInbox:[{messageId:'a'},{messageId:'c'}]},
 'chatV3Accounts/bia/devices/b/inbox/a':{senderUid:A},'chatV3Accounts/bia/devices/b/inbox/c':{senderUid:C},
 'chatV3Media/bia':{used:100,items:[{id:'ma',bytes:50},{id:'mc',bytes:50}]},
 'chatV3Media/bia/items/ma':{targetUid:A,chunks:1,bytes:50},'chatV3Media/bia/items/ma/chunks/0':{data:'ciphertext'},
 'chatV3Media/bia/items/orphan':{targetUid:A,chunks:1,bytes:50},
 'chatV3Media/bia/items/mc':{targetUid:C,chunks:1,bytes:50},
 'chatV3Media/bia/items/mc/chunks/0':{data:'keep'},
 'chatV3P2P/bia/sessions/sa':{targetUid:A},'chatV3P2P/bia/sessions/sc':{targetUid:C},
 'chatV3PushTokens/ta':{uid:A},'chatV3PushTokens/tb':{uid:B},
 'chatV3PushJobs/ja':{actor:A,target:B},'chatV3PushJobs/jc':{actor:C,target:B},
 'chatV3Calls/ca':{caller:A,callee:B},'chatV3Calls/cc':{caller:B,callee:C},
 'chatV3CallSlots/ana':{callId:'ca'},'chatV3CallSlots/bia':{callId:'cc'},
 'chatV3CallInvites/bia':{callId:'cc',other:C},
 'reports/bia:ana':{from:B,to:A},'moderationAudit/keep':{target:A}
};
let rows=new Map(Object.entries(initial));
const ref=path=>({path,id:path.split('/').at(-1),delete:async()=>{rows.delete(path);}});
const snap=(map,path)=>({id:path.split('/').at(-1),ref:ref(path),exists:map.has(path),data:()=>map.get(path)});
function query(kind,name){let field,value,operator,limit=10;return {where(k,o,v){field=k;operator=o;value=v;return this;},limit(n){limit=n;return this;},async get(){const matches=[...rows.keys()].filter(p=>{const parts=p.split('/'),d=rows.get(p);return (kind==='group'?parts.at(-2)===name:parts.length===2&&parts[0]===name)&&(operator==='=='?d[field]===value:operator==='<='?typeof d[field]==='number'&&d[field]<=value:false);});return {docs:matches.slice(0,limit).map(p=>snap(rows,p))};}};}
const db={doc:ref,collection:n=>query('collection',n),collectionGroup:n=>query('group',n),recursiveDelete:async r=>{for(const k of [...rows.keys()])if(k===r.path||k.startsWith(r.path+'/'))rows.delete(k);},runTransaction:async fn=>{const next=new Map(rows);let wrote=false;const tx={get:async r=>{assert.equal(wrote,false,'all reads precede writes');return snap(next,r.path);},set:(r,v)=>{wrote=true;next.set(r.path,v);},delete:r=>{wrote=true;next.delete(r.path);}};const result=await fn(tx);rows=next;return result;}};
const auth={deleteUser:async uid=>{assert.equal(uid,A);if(failAuth)throw Error('temporary auth permission failure');authDeleted.push(uid);}};
(async()=>{
 const disabled=deletionWorker({db,auth,now:()=>time});assert.equal(await disabled.run(A),false);assert.deepEqual(Object.fromEntries(rows),initial);
 const w=deletionWorker({db,auth,now:()=>time,enabled:true});
 assert.equal(await w.run(B),false);assert.equal(await w.run('../x'),false);
 const authStep=scans.length+rootNames.length;
 for(let i=0;i<120&&rows.get('privacyRequests/ana').step<authStep;i++)assert.equal(await w.run(A),true);
 assert.equal(rows.get('privacyRequests/ana').step,authStep);
 assert.equal(await w.run(A),false);assert.equal(rows.get('privacyRequests/ana').state,'processing');assert.equal(authDeleted.length,0);
 assert.equal(await w.run(A),false);time+=60001;failAuth=false;
 assert.equal(await w.run(A),true);assert.equal(await w.run(A),true);assert.equal(rows.get('privacyRequests/ana').state,'completed');assert.deepEqual(authDeleted,[A]);assert.equal(await w.run(A),false);
 for(const key of ['users/ana','profiles/ana','requests/ana:bia','requests/ana:bia/messages/1','likes/ana:bia','albums/owned-a','albumShares/bia:owned-b:ana','chatV3Accounts/ana/devices/a','chatV3Accounts/bia/devices/b/inbox/a','chatV3Media/bia/items/ma/chunks/0','chatV3PushTokens/ta','chatV3PushJobs/ja','chatV3Calls/ca','chatV3P2P/bia/sessions/sa','users/bia/activity/message-a'])assert.equal(rows.has(key),false,key);
 for(const key of ['users/bia','users/carla','profiles/bia','likes/bia:carla','requests/bia:carla','chatV3Accounts/bia/devices/b/inbox/c','chatV3Media/bia/items/mc/chunks/0','chatV3CallSlots/bia','chatV3CallInvites/bia','chatV3Calls/cc','reports/bia:ana','moderationAudit/keep','accountRestrictions/ana','privacyRequests/bia'])assert.ok(rows.has(key),key);
 assert.equal(rows.get('chatV3CallSlots/bia').callId,'cc');assert.deepEqual(rows.get('chatV3Accounts/bia/devices/b').pendingInbox,[{messageId:'c'}]);assert.equal(rows.get('chatV3Media/bia').used,50);
 console.log('PASS: confirmed request only, disabled by default, bounded checkpoints, auth failure and retry, scoped cleanup, unrelated data preserved and residual restriction.');
})().catch(e=>{console.error(e);process.exitCode=1;});
