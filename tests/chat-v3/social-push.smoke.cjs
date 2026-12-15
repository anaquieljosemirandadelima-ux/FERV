'use strict';
// Push de curtidas e solicitações: só com evento real feito pelo chamador, recusa forjada, limites de taxa,
// bloqueio/restrição e notificação desligada não recebem, texto genérico. Também a rota HTTP (429).
const assert=require('node:assert/strict'),{Readable}=require('node:stream');
const {pushService,sha,SOCIAL_PER_HOUR,SOCIAL_PAIR_COOLDOWN}=require('../../server/chat-v3/push.cjs');
const {handler}=require('../../server/chat-v3/http.cjs');
let clock=1700000000000,rows=new Map(),calls=[];
const users=['ana','bia','caio','duda'];for(const u of users)rows.set('users/'+u,{});
const snap=(map,path)=>({id:path.split('/').at(-1),exists:map.has(path),data:()=>map.get(path)});
const db={doc:path=>({path}),runTransaction:async fn=>{
 const staged=new Map(rows);let wrote=false;
 const tx={get:async r=>{assert.equal(wrote,false,'Firestore reads must precede writes');return snap(staged,r.path);},set:(r,v)=>{wrote=true;staged.set(r.path,v);},create:(r,v)=>{wrote=true;if(staged.has(r.path))throw Error('ALREADY_EXISTS');staged.set(r.path,v);},delete:r=>{wrote=true;staged.delete(r.path);}};
 const result=await fn(tx);rows=staged;return result;
}};
const auth={verifyIdToken:async(t,revoked)=>{assert.equal(revoked,true);if(!users.includes(t))throw Object.assign(Error('Auth'),{code:'auth/argument-error'});return {uid:t};}};
const messaging={sendEachForMulticast:async payload=>{calls.push(payload);return {successCount:payload.tokens.length,responses:payload.tokens.map(()=>({success:true}))};}};
const service=pushService({auth,db,messaging,now:()=>clock});
const ts=t=>({toMillis:()=>t});
const pushesTo=uid=>calls.filter(c=>c.tokens.includes('fcm:'+uid+'-device-token-1234567890')).length;
const jobs=()=>[...rows.keys()].filter(k=>k.startsWith('chatV3PushJobs/')).length;
function call(h,url,token,body){
 const req=Readable.from([Buffer.from(JSON.stringify(body))]);Object.assign(req,{method:'POST',url,headers:{authorization:'Bearer '+token,'content-type':'application/json'}});
 return new Promise((resolve,reject)=>{const res={statusCode:0,setHeader(){},end(d){resolve({status:this.statusCode,body:d?JSON.parse(d):null});}};h(req,res).catch(reject);});
}
async function run(){
 for(const u of users)await service.register(u,{token:'fcm:'+u+'-device-token-1234567890',enabled:true});

 // 1) Sem curtida real: nada é enviado.
 await assert.rejects(service.social('ana',{kind:'like',id:'ana:bia'}),/Event unavailable/);
 assert.equal(calls.length,0);assert.equal(jobs(),0);

 // 2) Curtida real feita pelo chamador: um aviso genérico ao destinatário, sem quem nem o quê.
 rows.set('likes/ana:bia',{from:'ana',to:'bia',createdAt:ts(clock)});
 assert.deepEqual(await service.social('ana',{kind:'like',id:'ana:bia'}),{ok:true});
 assert.equal(pushesTo('bia'),1);assert.equal(calls.length,1);
 assert.equal(calls[0].notification.body,'Você tem uma nova atividade.');assert.deepEqual(calls[0].data,{type:'ferv_activity'});
 assert.ok(!/ana|bia|like|curt/i.test(JSON.stringify({n:calls[0].notification,d:calls[0].data})),'no sensitive content');
 assert.ok(rows.has('users/bia/activity/like:ana:bia:'+clock));
 // Repetir o mesmo evento não reenvia.
 await service.social('ana',{kind:'like',id:'ana:bia'});assert.equal(calls.length,1);

 // 3) Forjado: outra pessoa disparando a curtida de ana, id que não bate com o documento,
 //    campos extras, solicitação já respondida, evento antigo, token inválido.
 await assert.rejects(service.social('bia',{kind:'like',id:'ana:bia'}),/Event unavailable/);
 await assert.rejects(service.social('caio',{kind:'like',id:'ana:bia'}),/Event unavailable/);
 rows.set('likes/caio:duda',{from:'ana',to:'duda',createdAt:ts(clock)});
 await assert.rejects(service.social('ana',{kind:'like',id:'caio:duda'}),/Event unavailable/);
 rows.set('likes/ana:ana',{from:'ana',to:'ana',createdAt:ts(clock)});
 await assert.rejects(service.social('ana',{kind:'like',id:'ana:ana'}),/Event unavailable/);
 await assert.rejects(service.social('ana',{kind:'like',id:'ana:bia',target:'duda'}),/Invalid social event/);
 await assert.rejects(service.social('ana',{kind:'message',id:'ana:bia'}),/Invalid social event/);
 await assert.rejects(service.social('ana',{kind:'like',id:'../ana:bia'}),/Invalid social event/);
 rows.set('requests/ana:caio',{from:'ana',to:'caio',status:'declined',createdAt:ts(clock),updatedAt:ts(clock)});
 await assert.rejects(service.social('ana',{kind:'request',id:'ana:caio'}),/Event unavailable/);
 await assert.rejects(service.social('caio',{kind:'accepted',id:'ana:caio'}),/Event unavailable/);
 rows.set('likes/ana:caio',{from:'ana',to:'caio',createdAt:ts(clock-2*86400000)});
 await assert.rejects(service.social('ana',{kind:'like',id:'ana:caio'}),/expired/);
 await assert.rejects(service.social('intruso',{kind:'like',id:'ana:bia'}));
 assert.equal(calls.length,1,'forged events never push');

 // Solicitação pendente real: avisa; aceitar avisa quem pediu.
 rows.set('requests/caio:duda',{from:'caio',to:'duda',status:'pending',createdAt:ts(clock),updatedAt:ts(clock)});
 await assert.rejects(service.social('duda',{kind:'request',id:'caio:duda'}),/Event unavailable/);
 await service.social('caio',{kind:'request',id:'caio:duda'});assert.equal(pushesTo('duda'),1);
 clock+=1000;rows.set('requests/caio:duda',{...rows.get('requests/caio:duda'),status:'accepted',updatedAt:ts(clock)});
 await assert.rejects(service.social('caio',{kind:'accepted',id:'caio:duda'}),/Event unavailable/);
 await service.social('duda',{kind:'accepted',id:'caio:duda'});assert.equal(pushesTo('caio'),1);

 // 4) Limite por par: descurtir e curtir de novo não gera outro aviso dentro do intervalo.
 const before=calls.length;
 for(let i=0;i<3;i++){clock+=1000;rows.set('likes/ana:bia',{from:'ana',to:'bia',createdAt:ts(clock)});assert.deepEqual(await service.social('ana',{kind:'like',id:'ana:bia'}),{ok:true});}
 assert.equal(calls.length,before,'pair cooldown');
 clock+=SOCIAL_PAIR_COOLDOWN+1;rows.set('likes/ana:bia',{from:'ana',to:'bia',createdAt:ts(clock)});
 await service.social('ana',{kind:'like',id:'ana:bia'});assert.equal(calls.length,before+1,'after cooldown a new like notifies again');

 // 5) Limite por hora de quem dispara: acima de SOCIAL_PER_HOUR responde rateLimited e não envia.
 clock=Math.floor(clock/3600000)*3600000+3600000;
 for(let i=0;i<SOCIAL_PER_HOUR+3;i++){const u='alvo'+i;rows.set('users/'+u,{});rows.set('likes/bia:'+u,{from:'bia',to:u,createdAt:ts(clock)});}
 let ok=0,limited=0;
 for(let i=0;i<SOCIAL_PER_HOUR+3;i++){const r=await service.social('bia',{kind:'like',id:'bia:alvo'+i});if(r.rateLimited)limited++;else ok++;}
 assert.equal(ok,SOCIAL_PER_HOUR);assert.equal(limited,3);
 const h=handler({},{enabled:true,allowedOrigins:[],rateLimit:async()=>true,push:service});
 const http=await call(h,'/push/social','bia',{kind:'like',id:'bia:alvo'+(SOCIAL_PER_HOUR+1)});assert.equal(http.status,429);
 const forged=await call(h,'/push/social','caio',{kind:'like',id:'ana:bia'});assert.equal(forged.status,400);assert.deepEqual(forged.body,{error:'Request refused'});
 clock+=3600000;assert.equal((await call(h,'/push/social','bia',{kind:'like',id:'bia:alvo'+(SOCIAL_PER_HOUR+1)})).status,200,'next hour allowed');

 // 6) Bloqueado não recebe (nos dois sentidos), nem conta restrita; notificação desligada não recebe.
 const mark=calls.length;
 rows.set('users/duda/blocks/ana',{});rows.set('likes/ana:duda',{from:'ana',to:'duda',createdAt:ts(clock)});
 assert.deepEqual(await service.social('ana',{kind:'like',id:'ana:duda'}),{ok:true});
 rows.delete('users/duda/blocks/ana');rows.set('users/ana/blocks/caio',{});rows.set('likes/ana:caio',{from:'ana',to:'caio',createdAt:ts(clock)});
 await service.social('ana',{kind:'like',id:'ana:caio'});rows.delete('users/ana/blocks/caio');
 rows.set('accountRestrictions/duda',{});rows.set('likes/caio:duda',{from:'caio',to:'duda',createdAt:ts(clock)});
 await service.social('caio',{kind:'like',id:'caio:duda'});rows.delete('accountRestrictions/duda');
 assert.equal(calls.length,mark,'blocked/restricted never push');
 assert.ok(!rows.has('users/duda/activity/like:ana:duda:'+clock),'no activity for blocked actor');
 // Bloqueio depois de criado o aviso, antes do envio: o envio confere de novo e descarta.
 rows.set('likes/duda:ana',{from:'duda',to:'ana',createdAt:ts(clock)});
 const job=sha('like:duda:ana:'+clock);
 // Simula a corrida: cria o job sem enviar (sem FCM) e bloqueia antes do dispatch.
 const quiet=pushService({auth,db,messaging:null,now:()=>clock});await quiet.social('duda',{kind:'like',id:'duda:ana'});
 assert.equal(rows.get('chatV3PushJobs/'+job).status,'pending');rows.set('users/ana/blocks/duda',{});
 await service.dispatch(job);assert.equal(calls.length,mark);assert.equal(rows.get('chatV3PushJobs/'+job).status,'skipped');rows.delete('users/ana/blocks/duda');
 // Notificações desligadas no aparelho do destinatário: sem token, nada sai.
 await service.register('caio',{token:'fcm:caio-device-token-1234567890',enabled:false});
 rows.set('likes/duda:caio',{from:'duda',to:'caio',createdAt:ts(clock)});await service.social('duda',{kind:'like',id:'duda:caio'});
 assert.equal(calls.length,mark,'opted-out recipient gets nothing');
 console.log('PASS: social push only for a real like/request by the caller, forged/foreign/stale/malformed refused, per-pair cooldown, hourly cap with HTTP 429, blocked/restricted/opted-out never notified, generic text.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
