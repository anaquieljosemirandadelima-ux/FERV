const {initializeTestEnvironment}=require('@firebase/rules-unit-testing');
const {doc,runTransaction,setDoc}=require('firebase/firestore');
const {generateKeyPairSync,sign}=require('node:crypto');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {authority,proofText}=require('../../server/chat-v3/authority.cjs');
let env,service,db,clock;
const identity=()=>{const {privateKey,publicKey}=generateKeyPairSync('ed25519');return {privateKey,publicKey:publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('hex')};};
const signature=(challenge,identity)=>sign(null,proofText(challenge),identity.privateKey).toString('hex');
const key=n=>n.toString(16).padStart(64,'0');
const testAuth={verifyIdToken:async(token,revoked)=>{if(!revoked||!['alice','bob','old'].includes(token))throw Error('Unauthorized');return {uid:token==='old'?'alice':token,auth_time:Math.floor((token==='old'?clock-600000:clock)/1000)};}};
beforeAll(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-perto-v3',firestore:{rules:readFileSync(path.join(__dirname,'../../firestore.rules'),'utf8')}});
});
beforeEach(async()=>{
 clock=1700000000000;await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  db=ctx.firestore();
  await setDoc(doc(db,'users','alice'),{exists:true});await setDoc(doc(db,'users','bob'),{exists:true});
  await setDoc(doc(db,'requests','alice:bob'),{from:'alice',to:'bob',status:'accepted'});
 });
 // A transação de teste usa o emulador real, com privilégios do backend.
 service=authority({auth:testAuth,now:()=>clock,store:{atomic:async fn=>{
  let result;
  await env.withSecurityRulesDisabled(async ctx=>{
  const d=ctx.firestore();
  result=await runTransaction(d,tx=>fn({
   get:async path=>{const s=await tx.get(doc(d,path));return s.exists()?s.data():null;},
   create:(path,value)=>tx.set(doc(d,path),value),
   set:(path,value)=>tx.set(doc(d,path),value),
   delete:path=>tx.delete(doc(d,path))
  }));
 });return result;
 }}});
});
afterAll(()=>env.cleanup());
async function perform(uid,operation,actor,payload,who,other){
 const challenge=await service.issue(uid,operation,actor,payload);
 return service.execute(uid,challenge.id,payload,signature(challenge,who),other?signature(challenge,other):undefined);
}
async function first(uid,who){return (await perform(uid,'first',null,{signingPublicKey:who.publicKey},who)).deviceId;}
test('aparelhos distintos, vinculação autorizada e revogação efetiva no backend',async()=>{
 const a=identity(),b=identity(),attacker=identity(),id=await first('alice',a);
 await expect(first('alice',attacker)).rejects.toThrow(/already provisioned/);
 await expect(perform('alice','link',id,{signingPublicKey:b.publicKey},attacker,b)).rejects.toThrow(/proof/);
 const linked=(await perform('alice','link',id,{signingPublicKey:b.publicKey},a,b)).deviceId;
 expect(linked).not.toBe(id);
 await perform('alice','revoke',id,{target:linked},a);
 await expect(perform('alice','rotate',linked,{version:1,signedPublicPrekey:key(1),oneTimePublicPrekeys:[key(2)]},b)).rejects.toThrow(/revoked/);
 await expect(perform('alice','link',id,{signingPublicKey:b.publicKey},a,b)).rejects.toThrow(/already registered/);
});
test('desafios são vinculados a conta, operação e payload, descartados após uso e expiração',async()=>{
 const a=identity(),id=await first('alice',a),payload={version:1,signedPublicPrekey:key(1),oneTimePublicPrekeys:[key(2)]};
 const ch=await service.issue('alice','rotate',id,payload),sig=signature(ch,a);
 await expect(service.execute('bob',ch.id,payload,sig)).rejects.toThrow(/challenge/);
 await expect(service.execute('alice',ch.id,{...payload,version:2},sig)).rejects.toThrow(/changed/);
 await service.execute('alice',ch.id,payload,sig);
 await expect(service.execute('alice',ch.id,payload,sig)).rejects.toThrow(/consumed/);
 const expired=await service.issue('alice','rotate',id,{...payload,version:2});clock+=121000;
 await expect(service.execute('alice',expired.id,{...payload,version:2},signature(expired,a))).rejects.toThrow(/Expired/);
 await expect(service.issue('old','revoke',id,{target:id})).rejects.toThrow(/Recent/);
});
test('rotação monotônica e consumo concorrente de pré-chaves sem reutilização',async()=>{
 const a=identity(),b=identity(),aid=await first('alice',a),bid=await first('bob',b);
 await perform('bob','rotate',bid,{version:1,signedPublicPrekey:key(1),oneTimePublicPrekeys:[key(2),key(3)]},b);
 await expect(perform('bob','rotate',bid,{version:1,signedPublicPrekey:key(4),oneTimePublicPrekeys:[key(5)]},b)).rejects.toThrow(/Stale/);
 const payload={targetUid:'bob',targetDevice:bid,requestId:'alice:bob'};
 const results=await Promise.all([perform('alice','claim',aid,payload,a),perform('alice','claim',aid,payload,a)]);
 expect(new Set(results.map(r=>r.oneTimePublicPrekey)).size).toBe(2);
 await expect(perform('alice','claim',aid,payload,a)).rejects.toThrow(/exhausted/);
 await expect(perform('bob','rotate',bid,{version:2,signedPublicPrekey:key(4),oneTimePublicPrekeys:[key(2)]},b)).rejects.toThrow(/already used/);
 await perform('bob','rotate',bid,{version:2,signedPublicPrekey:key(4),oneTimePublicPrekeys:[key(5)]},b);
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'users','bob','blocks','alice'),{createdAt:clock}));
 await expect(perform('alice','claim',aid,payload,a)).rejects.toThrow(/blocked/);
});

test('vinculação entre aparelhos com prova própria, aprovação e resolução sem copiar segredo',async()=>{
 const a=identity(),b=identity(),attacker=identity(),id=await first('alice',a);
 const payload={signingPublicKey:b.publicKey};
 expect(await perform('alice','resolveDevice',null,payload,b)).toEqual({deviceId:null,registered:true,revoked:false});
 await expect(perform('alice','approveLink',id,payload,a)).rejects.toThrow(/expired or unknown/);
 await expect(perform('alice','requestLink',null,payload,attacker)).rejects.toThrow(/proof/);
 await perform('alice','requestLink',null,payload,b);
 expect((await perform('alice','listLinks',id,{},a)).links[0].signingPublicKey).toBe(b.publicKey);
 const {deviceId}=await perform('alice','approveLink',id,payload,a);
 expect(await perform('alice','resolveDevice',null,payload,b)).toEqual({deviceId,registered:true,revoked:false});
 await perform('alice','revoke',id,{target:deviceId},a);
 expect(await perform('alice','resolveDevice',null,payload,b)).toEqual({deviceId:null,registered:true,revoked:true});
 await expect(perform('alice','requestLink',null,payload,b)).rejects.toThrow(/already registered/);
});

test('mídia em blocos usa transações reais; acesso expirado, bloqueado e remoção',async()=>{
 const a=identity(),b=identity(),aid=await first('alice',a),bid=await first('bob',b),mediaId='a'.repeat(32),raw=Buffer.alloc(50,7),chunk=raw.toString('base64');
 const begin={mediaId,requestId:'alice:bob',targetUid:'bob',targetDevices:[bid],bytes:raw.length,digest:'b'.repeat(64),albumId:null};
 await perform('alice','mediaBegin',aid,begin,a);
 await expect(perform('bob','mediaInfo',bid,{owner:'alice',mediaId},b)).rejects.toThrow(/incomplete/);
 await expect(perform('alice','mediaCommit',aid,{mediaId},a)).rejects.toThrow(/incomplete/);
 await perform('alice','mediaPut',aid,{mediaId,index:0,chunk},a);
 await perform('alice','mediaPut',aid,{mediaId,index:0,chunk},a);
 await expect(perform('alice','mediaPut',aid,{mediaId,index:0,chunk:Buffer.alloc(50,8).toString('base64')},a)).rejects.toThrow(/collision/);
 await perform('alice','mediaCommit',aid,{mediaId},a);
 expect((await perform('bob','mediaGet',bid,{owner:'alice',mediaId,index:0},b)).chunk).toBe(chunk);
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'users','bob','blocks','alice'),{createdAt:clock}));
 await expect(perform('bob','mediaGet',bid,{owner:'alice',mediaId,index:0},b)).rejects.toThrow(/blocked/);
 await perform('alice','mediaRemove',aid,{mediaId},a);
 await expect(perform('alice','mediaInfo',aid,{owner:'alice',mediaId},a)).rejects.toThrow(/unavailable/);
});
test('sinalização P2P só aceita resposta do aparelho destinatário e expira',async()=>{
 const a=identity(),b=identity(),aid=await first('alice',a),bid=await first('bob',b),mediaId='c'.repeat(32);
 const offer={mediaId,requestId:'alice:bob',targetUid:'bob',targetDevice:bid,offer:'v=0\r\no=offer'};
 await perform('alice','p2pOffer',aid,offer,a);
 await expect(perform('alice','p2pAnswer',aid,{owner:'alice',mediaId,answer:'v=0\r\no=answer'},a)).rejects.toThrow(/denied/);
 await perform('bob','p2pAnswer',bid,{owner:'alice',mediaId,answer:'v=0\r\no=answer'},b);
 expect((await perform('alice','p2pRead',aid,{owner:'alice',mediaId},a)).answer).toContain('answer');
 clock+=181000;
 await expect(perform('bob','p2pRead',bid,{owner:'alice',mediaId},b)).rejects.toThrow(/unavailable/);
});

test('chamadas: convite assinado, aceite exclusivo, bloqueio, limite de uma chamada e fim',async()=>{
 const a=identity(),b=identity(),aid=await first('alice',a),bid=await first('bob',b);
 await env.withSecurityRulesDisabled(async ctx=>{const d=ctx.firestore();for(const [uid,id,who] of [['alice',aid,a],['bob',bid,b]])await setDoc(doc(d,'chatV3Accounts',uid,'devices',id),{active:true,signingPublicKey:who.publicKey,protocolIdentity:{version:1}},{merge:true});});
 const callId='d'.repeat(32),offer='v=0\r\no=test-offer',answer='v=0\r\no=test-answer';
 const c={callId,requestId:'alice:bob',caller:'alice',callerDevice:aid,callee:'bob',calleeDevice:bid,mode:'video'};
 const callProof=(c,kind,sdp,who)=>sign(null,require('../../server/chat-v3/calls.cjs').proofText(c,kind,sdp),who.privateKey).toString('hex');
 const payload={callId,requestId:c.requestId,targetUid:'bob',targetDevice:bid,mode:c.mode,offer,proof:callProof(c,'offer',offer,a)};
 await expect(perform('alice','callStart',aid,{...payload,proof:callProof(c,'offer',offer,b)},a)).rejects.toThrow(/signature/);
 expect((await perform('alice','callStart',aid,payload,a)).state).toBe('ringing');
 expect((await perform('bob','callPoll',bid,{callId},b)).offer).toBe(offer);
 await expect(perform('alice','callAccept',aid,{callId,answer,proof:callProof(c,'answer',answer,a)},a)).rejects.toThrow(/not ringing/);
 const other={...c,callId:'e'.repeat(32)};
 await expect(perform('alice','callStart',aid,{...payload,callId:other.callId,proof:callProof(other,'offer',offer,a)},a)).rejects.toThrow(/busy/);
 await expect(perform('bob','callAccept',bid,{callId,answer,proof:callProof(c,'answer',answer,a)},b)).rejects.toThrow(/signature/);
 expect((await perform('bob','callAccept',bid,{callId,answer,proof:callProof(c,'answer',answer,b)},b)).state).toBe('accepted');
 expect((await perform('alice','callPoll',aid,{callId},a)).answer).toBe(answer);
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'users','bob','blocks','alice'),{createdAt:clock}));
 await expect(perform('alice','callPoll',aid,{callId},a)).rejects.toThrow(/blocked/);
 expect((await perform('bob','callEnd',bid,{callId},b)).state).toBe('ended');
});
test('chamada não atendida expira e não permite aceitar fora do prazo',async()=>{
 const a=identity(),b=identity(),aid=await first('alice',a),bid=await first('bob',b);
 await env.withSecurityRulesDisabled(async ctx=>{const d=ctx.firestore();for(const [uid,id,who] of [['alice',aid,a],['bob',bid,b]])await setDoc(doc(d,'chatV3Accounts',uid,'devices',id),{active:true,signingPublicKey:who.publicKey,protocolIdentity:{version:1}},{merge:true});});
 const callId='f'.repeat(32),offer='v=0\r\no=test-offer',answer='v=0\r\no=test-answer',c={callId,requestId:'alice:bob',caller:'alice',callerDevice:aid,callee:'bob',calleeDevice:bid,mode:'audio'};
 const proof=(kind,sdp,who)=>sign(null,require('../../server/chat-v3/calls.cjs').proofText(c,kind,sdp),who.privateKey).toString('hex');
 await perform('alice','callStart',aid,{callId,requestId:c.requestId,targetUid:'bob',targetDevice:bid,mode:'audio',offer,proof:proof('offer',offer,a)},a);
 clock+=61000;
 expect((await perform('bob','callPoll',bid,{callId},b)).state).toBe('missed');
 await env.withSecurityRulesDisabled(async ctx=>{const d=ctx.firestore();const {getDoc}=require('firebase/firestore');const c=(await getDoc(doc(d,'chatV3Calls',callId))).data();expect(c.offer).toBeNull();expect(c.answerProof).toBeNull();expect(c.signalExpiresAt).toBeUndefined();expect((await getDoc(doc(d,'users','bob','activity','call:'+callId))).data().callState).toBe('missed');});
 await expect(perform('bob','callAccept',bid,{callId,answer,proof:proof('answer',answer,b)},b)).rejects.toThrow(/not ringing/);
});

test('conta suspensa não pode emitir desafios e contato suspenso não pode receber chamadas',async()=>{
 const a=identity(),b=identity(),aid=await first('alice',a),bid=await first('bob',b);
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'accountRestrictions','bob'),{kind:'suspended',createdAt:clock}));
 await expect(perform('bob','listOwnDevices',bid,{},b)).rejects.toThrow(/restricted/);
 await expect(perform('alice','listPeerDevices',aid,{targetUid:'bob',requestId:'alice:bob'},a)).rejects.toThrow(/restricted/);
});
