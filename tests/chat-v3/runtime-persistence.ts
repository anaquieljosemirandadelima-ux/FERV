import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nodeStore} from '@open-e2ee/signal-protocol-sdk/local/store/node';
import {generateIdentityKeyPair} from '@open-e2ee/signal-protocol-sdk/keys';
import {base64ToBytes} from '@open-e2ee/signal-protocol-sdk/encoding';
import {ChatV3Runtime} from './chatV3Core';
import {createChatV3Transport} from './chatV3Transport';
import authorityModule from './authority.cjs';
const {authority}=authorityModule;
const requestId='alice:bob';
let data=new Map<string,any>([['users/alice',{}],['users/bob',{}],['requests/'+requestId,{from:'alice',to:'bob',status:'accepted'}]]);
let tail=Promise.resolve<unknown>(undefined);
const service=authority({auth:{verifyIdToken:async(token:string,revoked:boolean)=>{assert.ok(revoked);assert.ok(['alice','bob'].includes(token));return {uid:token,auth_time:Math.floor(Date.now()/1000)};}},store:{atomic(fn:any){const result=tail.then(async()=>{const next=new Map(data);const r=await fn({get:async(path:string)=>next.get(path)??null,create:(path:string,value:any)=>{assert.ok(!next.has(path));next.set(path,value);},set:(path:string,value:any)=>next.set(path,value),delete:(path:string)=>next.delete(path)});data=next;return r;});tail=result.catch(()=>{});return result;}}});
let failSend=false;
const hash=async(s:string)=>createHash('sha256').update(s).digest('hex');
const root=await mkdtemp(join(tmpdir(),'ferv-v3-test-'));
const values=new Map<string,Uint8Array>();
const vault={custody:'app-vault' as const,getSecret:async(n:string)=>values.get(n)?.slice()??null,setSecret:async(n:string,v:Uint8Array)=>{values.set(n,v.slice());},deleteSecret:async(n:string)=>{values.delete(n);}};
const open=new Set<ChatV3Runtime>();
async function party(uid:string,label:string){
 const storage=await nodeStore({directory:root,name:label+'.db',vault,encryptionAtRest:true,logger:{}});
 let identity=await storage.getIdentityKey();if(!identity){identity=await generateIdentityKeyPair();await storage.storeIdentityKey(identity);await storage.setLocalRegistrationId(identity.registrationId);}
 const fetcher=async(url:RequestInfo|URL,options?:RequestInit)=>{
  try{
   const body=JSON.parse(options!.body as string);
   if(String(url).endsWith('/issue')){
    if(failSend&&body.operation==='sendEnvelope')return new Response('{}',{status:503});
    return Response.json(await service.issue(uid,body.operation,body.actor,body.payload));
   }
   if(String(url).endsWith('/call')&&failSend&&body.challenge?.operation==='sendEnvelope')return new Response('{}',{status:503});
   if(String(url).endsWith('/call'))return Response.json(await service.direct(uid,body.challenge,body.payload,body.signature,body.newSignature));
   return Response.json(await service.execute(uid,body.challengeId,body.payload,body.signature,body.newSignature));
  }catch(e){return new Response(JSON.stringify({error:String(e)}),{status:400});}
 };
 const transport=createChatV3Transport({url:'https://example.invalid',uid,seed:base64ToBytes(identity.signingKey.privateKey),hash,getToken:async()=>uid,fetcher:fetcher as typeof fetch});
 const runtime=new ChatV3Runtime(uid,storage,transport,{hash,random:async n=>randomBytes(n),assertSession:()=>{}});
 open.add(runtime);return runtime;
}
async function sendDone(rt:ChatV3Runtime,r:string,peer:string,text:string){const row=await rt.send(r,peer,text);await rt.settled();return (await rt.history(r)).find(x=>x.id===row.id)!;}
async function close(rt:ChatV3Runtime){await rt.close();open.delete(rt);}
try{
 let a=await party('alice','a'),b=await party('bob','b');
 await a.enroll();await a.maintain();
 // Contato ainda sem aparelho: a mensagem fica na fila, sem erro, e sai quando ele ativar.
 const queued=await sendDone(a,requestId,'bob','Mensagem na fila antes do contato abrir o app');
 assert.equal(queued.status,'pending');assert.equal(queued.error,undefined);
 assert.equal(await a.flushPending(requestId),0);
 await b.enroll();await b.maintain();
 assert.equal(await a.flushPending(),1);
 await b.receive(requestId,'alice');
 assert.equal((await b.history(requestId))[0]?.text,queued.text);
 const ad=(await b.peerDevices('alice',requestId))[0],bd=(await a.peerDevices('bob',requestId))[0];
 assert.equal(await a.safetyCode('bob',bd,requestId),await b.safetyCode('alice',ad,requestId));
 assert.ok(await a.verified('bob',bd));assert.ok(await b.verified('alice',ad));
 const first=await sendDone(a,requestId,'bob','Persistência de verdade 🔐');
 assert.equal(first.status,'sent',first.error);
 await b.receive(requestId,'alice');
 assert.equal((await b.history(requestId)).find(x=>x.id===first.id)?.text,first.text);
 // Responder a uma mensagem: a citação chega cifrada junto.
 const answer=await b.send(requestId,'alice','Respondendo',{id:first.id,from:'alice',text:first.text});await b.settled();
 await a.receive(requestId,'bob');
 assert.deepEqual((await a.history(requestId)).find(x=>x.id===answer.id)?.reply,{id:first.id,from:'alice',text:first.text});
 // Dois tiques: o celular do contato confirma a entrega de volta, cifrado.
 await a.receive(requestId,'bob');
 assert.equal((await a.history(requestId)).find(x=>x.id===first.id)?.status,'delivered');
 assert.ok(!(await b.history(requestId)).some(x=>x.text===''));
 assert.ok(!JSON.stringify([...data]).includes(first.text));
 await close(a);await close(b);
 a=await party('alice','a');b=await party('bob','b');
 await a.resolve();await b.resolve();
 assert.equal((await b.history(requestId)).find(x=>x.id===first.id)?.text,first.text);
 assert.ok(await a.verified('bob',bd));assert.ok(await b.verified('alice',ad));
 failSend=true;const pending=await sendDone(a,requestId,'bob','Mensagem pendente após falha de rede');
 assert.equal(pending.status,'pending');assert.ok(pending.copies?.length);
 await close(a);a=await party('alice','a');await a.resolve();
 failSend=false;const retried=await a.retry(requestId,pending.id);
 assert.equal(retried.status,'sent',retried.error);
 await b.receive(requestId,'alice');
 assert.equal((await b.history(requestId)).find(x=>x.id===pending.id)?.text,pending.text);
 const raw=Uint8Array.from([1,2,3,4,255,127,9]);
 const media=await a.sendMedia(requestId,'bob',{data:raw,name:'teste.pdf',mime:'application/pdf'});
 assert.equal(media.status,'sent',media.error);
 await b.receive(requestId,'alice');
 const incoming=(await b.history(requestId)).find(x=>x.id===media.id);
 assert.ok(incoming?.media);assert.deepEqual(await b.downloadMedia(incoming.media),raw);
 assert.ok(!JSON.stringify([...data]).includes(incoming.media.key));
 await a.removeMedia(media.media!);
 await assert.rejects(b.downloadMedia(incoming.media));
 data.set('albums/al1',{owner:'alice',archived:false});data.set('albumShares/alice:al1:bob',{owner:'alice',viewer:'bob',albumId:'al1',createdAt:{toMillis:()=>1700000000000},expiresAt:{toMillis:()=>Date.now()+3600000}});
 const ownMedia=await a.albumUpload('al1',{data:raw,name:'meu.png',mime:'image/png'});assert.deepEqual(await a.downloadMedia(ownMedia),raw);assert.equal((await a.albumItems('al1'))[0].mediaId,ownMedia.mediaId);
 await assert.rejects(b.downloadMedia(ownMedia));
 const shared=await a.sendMedia(requestId,'bob',{data:raw,name:'privado.png',mime:'image/png'},'al1');
 assert.equal(shared.status,'sent',shared.error);await b.receive(requestId,'alice');
 const privateMedia=(await b.history(requestId)).find(x=>x.id===shared.id)?.media;
 assert.ok(privateMedia);assert.deepEqual(await b.downloadMedia(privateMedia),raw);
 data.delete('albumShares/alice:al1:bob');await assert.rejects(b.downloadMedia(privateMedia));
 data.set('albumShares/alice:al1:bob',{owner:'alice',viewer:'bob',albumId:'al1',createdAt:{toMillis:()=>1700000001000},expiresAt:{toMillis:()=>Date.now()+3600000}});await assert.rejects(b.downloadMedia(privateMedia));
 const reshared=await a.sendMedia(requestId,'bob',{data:raw,name:'novo.png',mime:'image/png'},'al1');assert.equal(reshared.status,'sent',reshared.error);await b.receive(requestId,'alice');const newPointer=(await b.history(requestId)).find(x=>x.id===reshared.id)?.media;assert.ok(newPointer);assert.deepEqual(await b.downloadMedia(newPointer),raw);
 const direct=await a.directMedia(requestId,'bob',{data:raw,name:'direto.png',mime:'image/png'});assert.equal(direct.status,'sent',direct.error);await b.receive(requestId,'alice');const pointer=(await b.history(requestId)).find(x=>x.id===direct.id)?.media;assert.ok(pointer);assert.equal(pointer.transport,'p2p');
 await a.p2pOffer(requestId,'bob',direct.media!,'v=0\r\no=test-offer');const signal=await b.p2pRead(pointer);assert.equal(signal.sourceDevice,a.deviceId);await b.p2pAnswer(pointer,'v=0\r\no=test-answer');assert.ok((await a.p2pRead(direct.media!)).answer);await b.persistDirect(pointer,await a.directData(direct.media!));assert.deepEqual(await b.downloadMedia(pointer),raw);await a.p2pClose(direct.media!);await assert.rejects(b.p2pRead(pointer));
 const call=await a.startCall(requestId,'bob',bd,'video','v=0\r\no=call-offer');assert.equal(call.state,'ringing');
 const ringing=await b.pollCall(call.callId);await b.checkCallPeer(ringing,'alice',requestId,ad);assert.equal(ringing.offer,call.offer);
 const answered=await b.acceptCall(ringing,'alice',requestId,ad,'v=0\r\no=call-answer');assert.equal(answered.state,'accepted');
 const remoteAnswer=await a.pollCall(call.callId);await a.checkCallPeer(remoteAnswer,'bob',requestId,bd);assert.equal(remoteAnswer.answer,'v=0\r\no=call-answer');
 assert.equal((await a.endCall(call.callId)).state,'ended');
 const linked=await party('bob','b2');
 const resolve=await linked.resolve();assert.equal(resolve.deviceId,null);assert.equal(resolve.registered,true);
 await linked.requestLink();await b.approveLink(linked.publicKey);await linked.resolve();await linked.maintain();
 const linkedId=linked.deviceId;assert.ok(linkedId);
 const linkedRemote=(await a.peerDevices('bob',requestId,true)).find(d=>d.deviceId===linkedId)!;
 await a.verify('bob',linkedRemote);await linked.verify('alice',ad);
 const fanout=await sendDone(a,requestId,'bob','Entrega por aparelho');assert.equal(fanout.status,'sent',fanout.error);
 await linked.receive(requestId,'alice');await b.receive(requestId,'alice');
 assert.equal((await linked.history(requestId))[0]?.text,fanout.text);
 await b.revoke(linkedId);await assert.rejects(linked.maintain());
 await assert.rejects(linked.receive(requestId,'alice'));
 const after=await sendDone(a,requestId,'bob','Somente aparelho ativo');assert.equal(after.status,'sent',after.error);
 await b.receive(requestId,'alice');
 assert.equal((await b.history(requestId)).find(x=>x.id===after.id)?.text,after.text);
 console.log('PASS: núcleo real do aplicativo, SQLCipher persistente, retomada após reinício, fanout, verificação, revogação e histórico.');
}finally{await Promise.allSettled([...open].map(rt=>rt.close()));await rm(root,{recursive:true,force:true});}
