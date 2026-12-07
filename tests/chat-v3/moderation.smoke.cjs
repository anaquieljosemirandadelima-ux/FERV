'use strict';
const assert=require('node:assert/strict'),{moderation}=require('../../server/chat-v3/moderation.cjs');
const t=1700000000000,rows=new Map([['users/ana',{}],['profiles/ana',{visible:true}],['discoveries/ana',{geohash:'abcde'}],['presence/ana',{}],['reports/bia:ana',{from:'bia',to:'ana',reason:'spam',createdAt:{toMillis:()=>t}}]]);
let roles={admin:true};
const snap=(map,path)=>({id:path.split('/').at(-1),exists:map.has(path),data:()=>map.get(path)});
const db={doc:path=>({path,get:async()=>snap(rows,path)}),collection:name=>{let after=null,limit=40;const q={orderBy:()=>q,limit:n=>{limit=n;return q;},startAfter:x=>{after=x;return q;},get:async()=>({docs:[...rows.keys()].filter(k=>k.startsWith(name+'/')&&k.split('/').length===2&&(!after||k.split('/')[1]>after)).sort().slice(0,limit).map(k=>snap(rows,k))})};return q;},
 runTransaction:async fn=>{const next=new Map(rows);let write=false;const tx={get:async r=>{assert.equal(write,false);return snap(next,r.path);},set:(r,v)=>{write=true;next.set(r.path,v);},create:(r,v)=>{write=true;assert.ok(!next.has(r.path));next.set(r.path,v);},update:(r,v)=>{write=true;next.set(r.path,{...next.get(r.path),...v});},delete:r=>{write=true;next.delete(r.path);}};const res=await fn(tx);rows.clear();for(const [k,v] of next)rows.set(k,v);return res;}};
const auth={verifyIdToken:async(token,revoked)=>{assert.ok(revoked);if(!['admin','old','ana','bia'].includes(token))throw Error('auth');return {uid:token==='old'?'admin':token,fervModerator:token==='admin'||token==='old',auth_time:(t-(token==='old'?600000:0))/1000};},getUser:async uid=>({disabled:false,customClaims:{fervModerator:roles[uid]===true}})};
const s=moderation({auth,db,now:()=>t});
(async()=>{
 await assert.rejects(s.list('ana',{after:null}),/Moderator/);
 assert.equal((await s.list('admin',{after:null})).rows[0].decision,'pending');
 roles.admin=false;await assert.rejects(s.list('admin',{after:null}),/Moderator/);roles.admin=true;
 rows.set('accountRestrictions/admin',{kind:'suspended'});await assert.rejects(s.list('admin',{after:null}),/restricted/);rows.delete('accountRestrictions/admin');
 const p={reportId:'bia:ana',decision:'suspend',note:'Denúncia revisada'};
 // A moderator cannot decide a report they filed.
 rows.set('users/admin',{});rows.set('profiles/admin',{visible:true});rows.set('reports/admin:ana',{from:'admin',to:'ana',reason:'spam',createdAt:{toMillis:()=>t}});
 await assert.rejects(s.review('admin',{...p,reportId:'admin:ana'}),/Report unavailable/);rows.delete('reports/admin:ana');
 // Suspension committed between the role check and the write is re-checked inside the transaction.
 const originalTx=db.runTransaction;db.runTransaction=async fn=>{rows.set('accountRestrictions/admin',{kind:'suspended'});try{return await originalTx(fn);}finally{rows.delete('accountRestrictions/admin');}};
 await assert.rejects(s.review('admin',p),/restricted/);db.runTransaction=originalTx;
 assert.ok(!rows.has('accountRestrictions/ana'));
 await assert.rejects(s.review('old',p),/Recent/);
 await assert.rejects(s.review('ana',p),/Moderator/);
 await s.review('admin',p);assert.equal(rows.get('accountRestrictions/ana').kind,'suspended');assert.equal(rows.get('profiles/ana').visible,false);assert.ok(!rows.has('discoveries/ana')&&!rows.has('presence/ana'));
 await assert.rejects(s.review('admin',p),/already reviewed/);
 await assert.rejects(s.requestDeletion('ana',{confirm:'sim'}),/Explicit/);
 await s.requestDeletion('ana',{confirm:'EXCLUIR'});await s.requestDeletion('ana',{confirm:'EXCLUIR'});
 rows.set('users/bia',{});rows.set('profiles/bia',{visible:true});rows.set('privacyRequests/bia',{uid:'bia',state:'pending',confirmed:false});
 await s.requestDeletion('bia',{confirm:'EXCLUIR'});assert.equal(rows.get('accountRestrictions/bia').kind,'deletion_requested');assert.equal(rows.get('profiles/bia').visible,false);assert.equal(rows.get('privacyRequests/bia').confirmed,true);
 assert.equal((await s.listPrivacy('admin',{after:null})).rows[0].state,'pending');
 await s.review('admin',{...p,decision:'reinstate'});assert.equal(rows.get('accountRestrictions/ana').kind,'deletion_requested');
 assert.equal([...rows.keys()].filter(k=>k.startsWith('moderationAudit/')).length,2);
 assert.equal(rows.get('profiles/admin').visible,true);
 assert.equal(rows.get('reports/bia:ana').reason,'spam');
 console.log('PASS: role revocation, fresh authentication, report review, suspension, self-filed report refusal, write-point restriction recheck, immutable audit, deletion request and restriction preservation.');
})().catch(e=>{console.error(e);process.exitCode=1;});
