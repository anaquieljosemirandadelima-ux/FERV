'use strict';
// Contagem de itens do álbum: só o dono, só álbuns ativos, só itens próprios completos, só números.
const assert=require('node:assert/strict'),{Readable}=require('node:stream');
const {albumService}=require('../../server/chat-v3/albums.cjs');
const {handler}=require('../../server/chat-v3/http.cjs');
const rows=new Map();
function query(prefix,filters=[],fields=null,max=Infinity){
 return {where:(f,op,v)=>{assert.equal(op,'==');return query(prefix,[...filters,[f,v]],fields,max);},select:(...f)=>query(prefix,filters,f,max),limit:n=>query(prefix,filters,fields,n),
  get:async()=>({docs:[...rows].filter(([k])=>k.startsWith(prefix)&&k.slice(prefix.length).indexOf('/')<0).filter(([,v])=>filters.every(([f,x])=>(v[f]??null)===x)).slice(0,max)
   .map(([k,v])=>({id:k.split('/').at(-1),data:()=>fields?Object.fromEntries(fields.filter(f=>f in v).map(f=>[f,v[f]])):v}))})};
}
const db={collection:p=>query(p+'/')};
const auth={verifyIdToken:async(t,r)=>{assert.equal(r,true);if(!['ana','bia'].includes(t))throw Object.assign(Error('x'),{code:'auth/argument-error'});return {uid:t};}};
const item=(albumId,extra={})=>({owner:'ana',albumId,targetUid:null,requestId:null,complete:true,bytes:900,digest:'d'.repeat(64),key:'never-returned',name:'segredo.jpg',...extra});
rows.set('albums/praia',{owner:'ana',title:'Praia',archived:false});
rows.set('albums/treino',{owner:'ana',title:'Treino',archived:false});
rows.set('albums/velho',{owner:'ana',title:'Velho',archived:true});
rows.set('albums/dela',{owner:'bia',title:'Dela',archived:false});
for(let i=0;i<3;i++)rows.set('chatV3Media/ana/items/p'+i,item('praia'));
rows.set('chatV3Media/ana/items/t0',item('treino'));rows.set('chatV3Media/ana/items/t1',item('treino'));
rows.set('chatV3Media/ana/items/up',item('praia',{complete:false}));            // envio incompleto
rows.set('chatV3Media/ana/items/sent',item('praia',{targetUid:'bia',requestId:'ana:bia'})); // cópia enviada a contato
rows.set('chatV3Media/ana/items/arch',item('velho'));                            // álbum arquivado
rows.set('chatV3Media/ana/items/chat',item(null,{targetUid:'bia',requestId:'ana:bia'}));     // anexo de conversa
rows.set('chatV3Media/bia/items/x',{...item('dela'),owner:'bia'});
rows.set('chatV3Media/ana/items/p0/chunks/0',{data:'cifrado'});
const svc=albumService({auth,db});
function call(h,token,body){
 const req=Readable.from([Buffer.from(body)]);Object.assign(req,{method:'POST',url:'/albums/counts',headers:{authorization:'Bearer '+token,'content-type':'application/json'}});
 return new Promise((resolve,reject)=>{const res={statusCode:0,setHeader(){},end(d){resolve({status:this.statusCode,body:d?JSON.parse(d):null});}};h(req,res).catch(reject);});
}
(async()=>{
 assert.deepEqual(await svc.counts('ana',{}),{counts:{praia:3,treino:2}});
 assert.deepEqual(await svc.counts('bia',{}),{counts:{dela:1}});
 await assert.rejects(svc.counts('ana',{owner:'bia'}),/Invalid/);await assert.rejects(svc.counts('ana',null),/Invalid/);await assert.rejects(svc.counts('x',{}));
 const h=handler({},{enabled:true,allowedOrigins:[],rateLimit:async(_r,t)=>t!=='busy',albums:svc});
 const r=await call(h,'ana','{}');assert.equal(r.status,200);assert.deepEqual(r.body,{counts:{praia:3,treino:2}});
 assert.ok(!/segredo|never-returned|cifrado|digest|Praia/.test(JSON.stringify(r.body)),'only numbers keyed by album id');
 assert.equal((await call(h,'ana','{"albumId":"dela"}')).status,400);
 assert.equal((await call(h,'busy','{}')).status,429);
 assert.equal((await call(handler({},{enabled:true,allowedOrigins:[],rateLimit:async()=>true}),'ana','{}')).status,503);
 console.log('PASS: album item counts only for the authenticated owner, active albums, complete own items; no names, keys or ciphertext; strict input; rate limited; fail closed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
