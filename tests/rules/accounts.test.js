// Testes das regras do Firestore. Rodam no emulador: veja o README.
const { assertFails, assertSucceeds, initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { collection, doc, getDoc, getDocs, limit, query, where, serverTimestamp, setDoc, Timestamp, updateDoc, deleteDoc, writeBatch, runTransaction } = require('firebase/firestore');
const { readFileSync } = require('fs');
const path = require('path');

let env;
const years = (n) => { const d=new Date(); d.setUTCFullYear(d.getUTCFullYear()-n); d.setUTCHours(0,0,0,0); return Timestamp.fromDate(d); };
const profile = (age = 25) => ({ displayName: 'Ana', age, photoURL: null, bio: '', heightCm: null, weightKg: null, bodyType: null, styles: [], lookingFor: [], interests: [], visible: true, updatedAt: serverTimestamp() });
const userDoc = (birth) => ({ email: 'a@x.com', birthDate: birth, adultSelfDeclared: true, termsAcceptedAt: serverTimestamp(), createdAt: serverTimestamp() });

async function signup(uid, birth, age = 25) {
  const db = env.authenticatedContext(uid).firestore();
  const b = writeBatch(db);
  b.set(doc(db, 'users', uid), userDoc(birth));
  b.set(doc(db, 'profiles', uid), profile(age));
  return b.commit();
}

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-perto', firestore: { rules: readFileSync(path.join(__dirname, '../../firestore.rules'), 'utf8') } });
});
afterEach(() => env.clearFirestore());
afterAll(() => env.cleanup());

test('maior de idade cria conta e perfil', async () => { await assertSucceeds(signup('ana', years(25))); });
test('menor de 18 é recusado no servidor', async () => { await assertFails(signup('bia', years(17))); });
test('não cria conta em nome de outra pessoa', async () => {
  const db = env.authenticatedContext('ana').firestore();
  await assertFails(setDoc(doc(db, 'users', 'outra'), userDoc(years(30))));
});
test('dados privados: só o dono lê', async () => {
  await signup('ana', years(25));
  await assertSucceeds(getDoc(doc(env.authenticatedContext('ana').firestore(), 'users', 'ana')));
  await assertFails(getDoc(doc(env.authenticatedContext('caio').firestore(), 'users', 'ana')));
});
test('perfil: lê quem tem conta; anônimo não lê', async () => {
  await signup('ana', years(25));
  await signup('caio', years(30), 30);
  await assertSucceeds(getDoc(doc(env.authenticatedContext('caio').firestore(), 'profiles', 'ana')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'profiles', 'ana')));
  await assertFails(getDoc(doc(env.authenticatedContext('semconta').firestore(), 'profiles', 'ana')));
});
test('edição: dono edita, idade não muda, campos estranhos são recusados', async () => {
  await signup('ana', years(25));
  const db = env.authenticatedContext('ana').firestore();
  await assertSucceeds(updateDoc(doc(db, 'profiles', 'ana'), { bio: 'Oi', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'profiles', 'ana'), { age: 19, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'profiles', 'ana'), { admin: true, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(env.authenticatedContext('caio').firestore(), 'profiles', 'ana'), { bio: 'x', updatedAt: serverTimestamp() }));
});
test('data de nascimento não pode ser alterada depois', async () => {
  await signup('ana', years(25));
  await assertFails(updateDoc(doc(env.authenticatedContext('ana').firestore(), 'users', 'ana'), { birthDate: years(40) }));
});

test('descoberta: somente titular publica área aproximada sem coordenadas',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore();
 const ref=doc(a,'discoveries','ana');
 await assertSucceeds(setDoc(ref,{geohash:'7pk3x',updatedAt:serverTimestamp()}));
 await assertFails(setDoc(ref,{geohash:'7pk3x',lat:-3.7,updatedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(ref,{geohash:'7pk3xbcde',updatedAt:serverTimestamp()}));
 await assertFails(setDoc(ref,{geohash:'7pk3xb',updatedAt:serverTimestamp()}));
 await assertFails(setDoc(doc(b,'discoveries','ana'),{geohash:'7pk3x',updatedAt:serverTimestamp()}));
 await assertFails(getDocs(query(collection(env.unauthenticatedContext().firestore(),'discoveries'),limit(10))));
 await assertFails(getDocs(collection(b,'discoveries')));
 await assertFails(getDocs(query(collection(b,'discoveries'),limit(10))));
 await assertFails(getDoc(doc(b,'discoveries','ana')));
 await assertSucceeds(getDoc(ref));
 await assertSucceeds(deleteDoc(ref));
});
test('perfil oculto não pode ser lido por outra conta',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore();
 await assertSucceeds(updateDoc(doc(a,'profiles','ana'),{visible:false,updatedAt:serverTimestamp()}));
 await assertFails(getDoc(doc(b,'profiles','ana')));
});
test('curtidas só podem ser criadas pelo remetente e lidas pelos participantes',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));await signup('caio',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore(),c=env.authenticatedContext('caio').firestore();
 await assertSucceeds(setDoc(doc(a,'likes','ana:bia'),{from:'ana',to:'bia',createdAt:serverTimestamp()}));
 await assertFails(setDoc(doc(c,'likes','ana:caio'),{from:'ana',to:'caio',createdAt:serverTimestamp()}));
 await assertSucceeds(getDocs(query(collection(b,'likes'),where('to','==','bia'),limit(100))));
 await assertFails(getDoc(doc(c,'likes','ana:bia')));
 await assertFails(deleteDoc(doc(b,'likes','ana:bia')));
 await assertSucceeds(deleteDoc(doc(a,'likes','ana:bia')));
});
test('somente destinatário aceita ou recusa solicitação pendente',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore();
 await assertSucceeds(setDoc(doc(a,'requests','ana:bia'),{from:'ana',to:'bia',status:'pending',createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(doc(a,'requests','ana:bia'),{status:'accepted',updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(doc(b,'requests','ana:bia'),{status:'accepted',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(doc(b,'requests','ana:bia'),{status:'declined',updatedAt:serverTimestamp()}));
});

test('bloqueios privados impedem perfil e novas interações nas duas direções',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore();
 await assertSucceeds(setDoc(doc(a,'requests','ana:bia'),{from:'ana',to:'bia',status:'pending',createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(doc(a,'users','ana','blocks','bia'),{createdAt:serverTimestamp()}));
 await assertFails(getDoc(doc(b,'users','ana','blocks','bia')));
 await assertFails(getDoc(doc(b,'profiles','ana')));
 await assertFails(getDoc(doc(a,'profiles','bia')));
 await assertFails(setDoc(doc(b,'likes','bia:ana'),{from:'bia',to:'ana',createdAt:serverTimestamp()}));
 await assertFails(updateDoc(doc(b,'requests','ana:bia'),{status:'accepted',updatedAt:serverTimestamp()}));
 await assertSucceeds(deleteDoc(doc(a,'users','ana','blocks','bia')));
 await assertSucceeds(getDoc(doc(b,'profiles','ana')));
});
test('favoritos são exclusivos do titular; denúncias não são públicas',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore();
 await assertSucceeds(setDoc(doc(a,'users','ana','favorites','bia'),{createdAt:serverTimestamp()}));
 await assertFails(getDoc(doc(b,'users','ana','favorites','bia')));
 await assertSucceeds(getDocs(query(collection(a,'users','ana','favorites'),limit(100))));
 const report=doc(a,'reports','ana:bia');
 await assertSucceeds(setDoc(report,{from:'ana',to:'bia',reason:'spam',createdAt:serverTimestamp()}));
 await assertSucceeds(getDoc(report));
 await assertFails(getDoc(doc(b,'reports','ana:bia')));
 await assertFails(getDocs(query(collection(a,'reports'),limit(100))));
 await assertFails(setDoc(report,{from:'ana',to:'bia',reason:'other',createdAt:serverTimestamp()}));
});
test('ocultar perfil exige remover a descoberta no mesmo lote',async()=>{
 await signup('ana',years(25));
 const a=env.authenticatedContext('ana').firestore();
 await assertSucceeds(setDoc(doc(a,'discoveries','ana'),{geohash:'7pk3x',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(doc(a,'profiles','ana'),{visible:false,updatedAt:serverTimestamp()}));
 const batch=writeBatch(a);
 batch.update(doc(a,'profiles','ana'),{visible:false,updatedAt:serverTimestamp()});
 batch.delete(doc(a,'discoveries','ana'));
 await assertSucceeds(batch.commit());
 await assertFails(setDoc(doc(a,'discoveries','ana'),{geohash:'7pk3x',updatedAt:serverTimestamp()}));
});

test('envelopes somente em contato aceito, por participantes não bloqueados, sem campos de texto livre',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));await signup('caio',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore(),c=env.authenticatedContext('caio').firestore();
 const req=doc(a,'requests','ana:bia');
 await assertSucceeds(setDoc(req,{from:'ana',to:'bia',status:'pending',createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
 const message=(db,id)=>doc(db,'requests','ana:bia','messages',id);
 const envelope=()=>({senderId:'ana',format:'ferv-box-v2',ciphertext:'a'.repeat(100),createdAt:serverTimestamp()});
 await assertSucceeds(setDoc(doc(a,'chatKeys','ana'),{publicKey:'a'.repeat(64),createdAt:serverTimestamp()}));
 await assertSucceeds(setDoc(doc(b,'chatKeys','bia'),{publicKey:'b'.repeat(64),createdAt:serverTimestamp()}));
 await assertFails(setDoc(message(a,'pending'),envelope()));
 await assertSucceeds(updateDoc(doc(b,'requests','ana:bia'),{status:'accepted',updatedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(message(a,'valid'),envelope()));
 await assertFails(setDoc(message(a,'plaintext'),{...envelope(),text:'dados privados'}));
 await assertFails(setDoc(message(b,'forged'),envelope()));
 await assertFails(setDoc(message(c,'outsider'),{...envelope(),senderId:'caio'}));
 await assertSucceeds(getDoc(message(b,'valid')));
 await assertFails(getDoc(message(c,'valid')));
 await assertSucceeds(getDocs(query(collection(b,'requests','ana:bia','messages'),limit(100))));
 await assertFails(getDocs(collection(b,'requests','ana:bia','messages')));
 await assertFails(updateDoc(message(a,'valid'),{ciphertext:'B'.repeat(64)}));
 await assertFails(deleteDoc(message(a,'valid')));
 await assertSucceeds(setDoc(doc(a,'users','ana','blocks','bia'),{createdAt:serverTimestamp()}));
 await assertFails(setDoc(message(a,'blocked'),envelope()));
 await assertFails(getDoc(message(b,'valid')));
});
test('preferências de conversa são privadas e restritas a contatos aceitos',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));await signup('caio',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore(),c=env.authenticatedContext('caio').firestore();
 await assertSucceeds(setDoc(doc(a,'requests','ana:bia'),{from:'ana',to:'bia',status:'pending',createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
 const prefs=(db,uid)=>doc(db,'users',uid,'conversationPreferences','ana:bia');
 const data=()=>({muted:true,archived:false,updatedAt:serverTimestamp()});
 await assertFails(setDoc(prefs(a,'ana'),data()));
 await assertSucceeds(updateDoc(doc(b,'requests','ana:bia'),{status:'accepted',updatedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(prefs(a,'ana'),data()));
 await assertFails(getDoc(prefs(b,'ana')));
 await assertFails(setDoc(prefs(c,'caio'),data()));
});

test('álbuns privados e autorizações temporárias, revogáveis e sem acesso de terceiros',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));await signup('caio',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore(),c=env.authenticatedContext('caio').firestore();
 const album=db=>doc(db,'albums','al1'),share=db=>doc(db,'albumShares','ana:al1:bia');
 await assertSucceeds(setDoc(album(a),{owner:'ana',title:'Privado',archived:false,createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
 await assertFails(getDoc(album(b)));
 const grant=()=>({owner:'ana',albumId:'al1',viewer:'bia',expiresAt:Timestamp.fromMillis(Date.now()+3600000),createdAt:serverTimestamp()});
 await assertFails(setDoc(share(c),grant()));
 await assertFails(setDoc(share(a),{...grant(),expiresAt:Timestamp.fromMillis(Date.now()-1000)}));
 await assertFails(setDoc(share(a),grant()));
 await assertSucceeds(setDoc(doc(a,'requests','ana:bia'),{from:'ana',to:'bia',status:'pending',createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(doc(b,'requests','ana:bia'),{status:'accepted',updatedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(share(a),grant()));
 await assertSucceeds(getDoc(album(b)));
 await assertFails(getDoc(album(c)));
 await assertFails(updateDoc(album(b),{title:'Novo',updatedAt:serverTimestamp()}));
 await assertSucceeds(getDocs(query(collection(b,'albumShares'),where('viewer','==','bia'),limit(100))));
 await assertFails(deleteDoc(share(b)));
 await assertSucceeds(deleteDoc(share(a)));
 await assertFails(getDoc(album(b)));
 await assertSucceeds(setDoc(share(a),grant()));
 await assertSucceeds(updateDoc(album(a),{archived:true,updatedAt:serverTimestamp()}));
 await assertFails(getDoc(album(b)));
 await assertFails(updateDoc(album(a),{archived:false,updatedAt:serverTimestamp()}));
});

test('idade de perfil deve corresponder à data declarada; cadastro atômico',async()=>{
 await assertFails(signup('ana',years(25),99));
 const db=env.authenticatedContext('ana').firestore();
 await assertSucceeds(getDoc(doc(db,'users','ana')));
 expect((await getDoc(doc(db,'users','ana'))).exists()).toBe(false);
 await assertSucceeds(signup('ana',years(25),25));
});
test('aniversário de 18 anos aceito; véspera recusada',async()=>{
 await assertSucceeds(signup('ana',years(18),18));
 const tomorrow=new Date(years(18).toMillis()+86400000);
 await assertFails(signup('bia',Timestamp.fromDate(tomorrow),18));
});

test('transações podem consultar existência somente de relações próprias',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));await signup('caio',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore(),c=env.authenticatedContext('caio').firestore();
 await assertSucceeds(getDoc(doc(a,'likes','ana:bia')));
 await assertSucceeds(getDoc(doc(b,'requests','ana:bia')));
 await assertFails(getDoc(doc(c,'requests','ana:bia')));
 await assertFails(getDoc(doc(c,'likes','ana:bia')));
 await assertSucceeds(getDoc(doc(a,'reports','ana:bia')));
 await assertFails(getDoc(doc(b,'reports','ana:bia')));
});
test('impede solicitações cruzadas e duplicadas até em lote',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore();
 const req=(from,to)=>({from,to,status:'pending',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
 await assertSucceeds(setDoc(doc(a,'requests','ana:bia'),req('ana','bia')));
 await assertFails(setDoc(doc(b,'requests','bia:ana'),req('bia','ana')));
 await assertFails(setDoc(doc(a,'requests','ana:bia'),req('ana','bia')));
 await assertSucceeds(updateDoc(doc(b,'requests','ana:bia'),{status:'declined',updatedAt:serverTimestamp()}));
 await assertFails(setDoc(doc(b,'requests','bia:ana'),req('bia','ana')));
 await assertFails(deleteDoc(doc(a,'requests','ana:bia')));
});
test('bloqueio impede novos favoritos, solicitações, álbuns e mensagens; denúncia continua possível',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore();
 await assertSucceeds(setDoc(doc(a,'users','ana','blocks','bia'),{createdAt:serverTimestamp()}));
 await assertFails(setDoc(doc(b,'users','bia','favorites','ana'),{createdAt:serverTimestamp()}));
 await assertFails(setDoc(doc(b,'requests','bia:ana'),{from:'bia',to:'ana',status:'pending',createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(doc(b,'reports','bia:ana'),{from:'bia',to:'ana',reason:'harassment',createdAt:serverTimestamp()}));
 await assertFails(getDoc(doc(a,'reports','bia:ana')));
});

test('fluxo transacional real cria uma solicitação única em ambas as direções',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));await signup('caio',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore(),c=env.authenticatedContext('caio').firestore();
 async function send(store,from,to){
   const ref=doc(store,'requests',from+':'+to),reverse=doc(store,'requests',to+':'+from);
   return runTransaction(store,async tx=>{
     const own=await tx.get(ref),incoming=await tx.get(reverse);
     if(own.exists()||incoming.exists())return;
     tx.set(ref,{from,to,status:'pending',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
   });
 }
 await assertSucceeds(send(a,'ana','bia'));
 await assertSucceeds(send(a,'ana','bia'));
 await assertSucceeds(send(b,'bia','ana'));
 expect((await getDoc(doc(a,'requests','ana:bia'))).data().status).toBe('pending');
 expect((await getDoc(doc(b,'requests','bia:ana'))).exists()).toBe(false);
 await assertFails(send(c,'ana','bia'));
 await assertSucceeds(runTransaction(b,async tx=>{
   const ref=doc(b,'requests','ana:bia');const snap=await tx.get(ref);
   expect(snap.data().status).toBe('pending');
   tx.update(ref,{status:'accepted',updatedAt:serverTimestamp()});
 }));
 await assertFails(runTransaction(a,async tx=>{
   const ref=doc(a,'requests','ana:bia');await tx.get(ref);tx.delete(ref);
 }));
});
test('fluxo transacional de curtida e denúncia pode ser repetido sem duplicar registros',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore();
 const like=doc(a,'likes','ana:bia'),report=doc(a,'reports','ana:bia');
 for(let i=0;i<2;i++){
   await assertSucceeds(runTransaction(a,async tx=>{if(!(await tx.get(like)).exists())tx.set(like,{from:'ana',to:'bia',createdAt:serverTimestamp()});}));
   await assertSucceeds(runTransaction(a,async tx=>{if(!(await tx.get(report)).exists())tx.set(report,{from:'ana',to:'bia',reason:'spam',createdAt:serverTimestamp()});}));
 }
 expect((await getDoc(like)).exists()).toBe(true);
 expect((await getDoc(report)).data().reason).toBe('spam');
 await assertFails(getDoc(doc(b,'reports','ana:bia')));
});

test('chave pública imutável, sem material privado e sem acesso de anônimo',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore();
 const ref=doc(a,'chatKeys','ana'),data=()=>({publicKey:'a'.repeat(64),createdAt:serverTimestamp()});
 await assertFails(setDoc(doc(b,'chatKeys','ana'),data()));
 await assertFails(setDoc(ref,{...data(),privateKey:'segredo'}));
 await assertSucceeds(setDoc(ref,data()));
 await assertSucceeds(getDoc(doc(b,'chatKeys','ana')));
 await assertFails(getDocs(query(collection(b,'chatKeys'),limit(100))));
 await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),'chatKeys','ana')));
 await assertFails(updateDoc(ref,{publicKey:'b'.repeat(64)}));
 await assertFails(deleteDoc(ref));
 await assertSucceeds(setDoc(doc(a,'users','ana','blocks','bia'),{createdAt:serverTimestamp()}));
 await assertFails(getDoc(doc(b,'chatKeys','ana')));
});

test('registro V3, desafios e pré-chaves são exclusivos do backend, inclusive para titular',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));
 await env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore();
  await setDoc(doc(db,'chatV3Accounts','ana'),{activeCount:1,revision:1});
  await setDoc(doc(db,'chatV3Accounts','ana','devices','device1'),{active:true,version:1});
  await setDoc(doc(db,'chatV3Challenges','nonce'),{uid:'ana'});
 });
 for(const db of [env.authenticatedContext('ana').firestore(),env.authenticatedContext('bia').firestore(),env.unauthenticatedContext().firestore()]){
  for(const parts of [['chatV3Accounts','ana'],['chatV3Accounts','ana','devices','device1'],['chatV3Challenges','nonce']]){
   const ref=doc(db,...parts);await assertFails(getDoc(ref));await assertFails(setDoc(ref,{active:true}));await assertFails(deleteDoc(ref));
  }
 }
});

test('presença opt-in só pode ser escrita pelo dono e lida por contato aceito não bloqueado',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));await signup('caio',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore(),c=env.authenticatedContext('caio').firestore();
 const presence=db=>doc(db,'presence','ana');
 await assertFails(setDoc(presence(b),{visible:true,activeAt:serverTimestamp()}));
 await assertSucceeds(setDoc(presence(a),{visible:true,activeAt:serverTimestamp()}));
 await assertSucceeds(setDoc(presence(a),{visible:true,online:false,activeAt:serverTimestamp()}));
 await assertFails(setDoc(presence(a),{visible:true,online:'sim',activeAt:serverTimestamp()}));
 await assertSucceeds(setDoc(presence(a),{visible:true,online:true,activeAt:serverTimestamp()}));
 await assertFails(getDoc(presence(b)));await assertFails(getDoc(presence(c)));
 await assertSucceeds(setDoc(doc(a,'requests','ana:bia'),{from:'ana',to:'bia',status:'pending',createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(doc(b,'requests','ana:bia'),{status:'accepted',updatedAt:serverTimestamp()}));
 await assertSucceeds(getDoc(presence(b)));await assertFails(getDoc(presence(c)));
 await assertSucceeds(setDoc(doc(a,'users','ana','blocks','bia'),{createdAt:serverTimestamp()}));
 await assertFails(getDoc(presence(b)));
});
test('notificações lidas são particulares; mídia cifrada e tokens são exclusivos do backend',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore();
 const read=db=>doc(db,'users','ana','notificationReads','like:bia:ana');
 await assertSucceeds(setDoc(read(a),{readAt:serverTimestamp()}));await assertSucceeds(getDoc(read(a)));
 await assertFails(getDoc(read(b)));await assertFails(setDoc(read(b),{readAt:serverTimestamp()}));
 for(const p of [['chatV3Media','ana'],['chatV3PushTokens','token'],['chatV3PushAccounts','ana'],['chatV3PushJobs','job']]){
  await assertFails(getDoc(doc(a,...p)));await assertFails(setDoc(doc(a,...p),{bad:true}));
 }
});

test('marcar todas as notificações é privado e eventos de atividade não aceitam escrita do cliente',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore();
 const state=db=>doc(db,'users','ana','notificationPrefs','state'),event=db=>doc(db,'users','ana','activity','event');
 await assertSucceeds(setDoc(state(a),{readThrough:serverTimestamp()}));
 await assertFails(getDoc(state(b)));await assertFails(setDoc(state(b),{readThrough:serverTimestamp()}));
 await assertFails(setDoc(event(a),{actor:'bia',kind:'message',createdAt:1}));
 await env.withSecurityRulesDisabled(ctx=>setDoc(event(ctx.firestore()),{actor:'bia',kind:'message',createdAt:1}));
 await assertSucceeds(getDoc(event(a)));await assertFails(getDoc(event(b)));
 await assertFails(getDoc(doc(a,'chatV3P2P','ana','sessions','x')));
});

test('convite de chamada particular; SDP e locks exclusivos do servidor',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore();
 const marker=db=>doc(db,'chatV3CallInvites','ana');
 await env.withSecurityRulesDisabled(ctx=>setDoc(marker(ctx.firestore()),{state:'ringing'}));
 await assertSucceeds(getDoc(marker(a)));await assertFails(getDoc(marker(b)));await assertFails(setDoc(marker(a),{state:'accepted'}));
 for(const p of ['chatV3Calls','chatV3CallSlots'])await assertFails(getDoc(doc(a,p,'ana')));
});

test('restrição impede usar o app ou editar visibilidade; somente backend modera',async()=>{
 await signup('ana',years(25));await signup('bia',years(25));
 const a=env.authenticatedContext('ana').firestore(),b=env.authenticatedContext('bia').firestore();
 const restriction=db=>doc(db,'accountRestrictions','ana');
 await assertFails(setDoc(restriction(a),{kind:'suspended'}));await assertFails(setDoc(restriction(b),{kind:'suspended'}));
 await env.withSecurityRulesDisabled(ctx=>setDoc(restriction(ctx.firestore()),{kind:'suspended',createdAt:1}));
 await assertSucceeds(getDoc(restriction(a)));await assertFails(getDoc(restriction(b)));
 await assertFails(getDoc(doc(b,'profiles','ana')));await assertFails(getDoc(doc(a,'profiles','bia')));
 await assertFails(updateDoc(doc(a,'profiles','ana'),{visible:true,updatedAt:serverTimestamp()}));
 await assertFails(setDoc(doc(a,'likes','ana:bia'),{from:'ana',to:'bia',createdAt:serverTimestamp()}));
 for(const collection of ['moderationReviews','moderationAudit','privacyRequests'])await assertFails(setDoc(doc(a,collection,'ana'),{state:'fake'}));
 await assertFails(getDoc(doc(a,'moderationAudit','x')));
});
