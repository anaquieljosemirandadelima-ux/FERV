'use strict';
// Conferência visual local (QA): servidor do chat ligado aos emuladores do Firebase + dados fictícios.
// Nunca usa credenciais reais. Uso: node scripts/qa/qa-server.cjs <pasta-com-cert.pem-key.pem-e-photos>
process.env.FIRESTORE_EMULATOR_HOST??='127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST??='127.0.0.1:9099';
const path=require('node:path'),fs=require('node:fs'),https=require('node:https');
const req=require('node:module').createRequire(path.join(__dirname,'../../server/chat-v3/package.json'));
const {initializeApp}=req('firebase-admin/app');
const {getAuth}=req('firebase-admin/auth');
const {getFirestore,Timestamp,FieldValue}=req('firebase-admin/firestore');
const {geohashForLocation}=req('geofire-common');
const {createAdminHandler}=require('../../server/chat-v3/admin-handler.cjs');
const dir=process.argv[2]??'/tmp/qa',PORT=8443,ORIGIN='http://localhost:8081';
const app=initializeApp({projectId:'demo-ferv'});
const auth=getAuth(app),db=getFirestore(app);
const PEOPLE=[
 ['teste','Teste',29,'Atlético',['Versátil'],['Encontro'],'Perfil de teste para conferir as telas.',[-23.5614,-46.6559]],
 ['bruno','Bruno',28,'Atlético',['Discreto','Barbados'],['Encontro','Amizade'],'Curto academia e praia.',[-23.5620,-46.6565]],
 ['rafael','Rafael',31,'Normal',['Ativo'],['Relacionamento'],'Café e cinema.',[-23.5640,-46.6540]],
 ['diego','Diego',26,'Magro',['Passivo'],['Encontro'],'Música e viagem.',[-23.5590,-46.6600]],
 ['carlos','Carlos',35,'Parrudo',['Ursos'],['Amizade'],'Natureza.',[-23.5680,-46.6500]],
 ['lucas','Lucas',24,'Forte',['Versátil'],['Encontro'],'Games.',[-23.5700,-46.6620]],
 ['thiago','Thiago',30,'Atlético',['Discreto'],['Relacionamento'],'Balada.',[-23.5550,-46.6450]],
 ['pedro','Pedro',27,'Normal',['Ativo'],['Amizade'],'',[-23.5800,-46.6700]],
];
async function seed(){
 const uid={};
 for(const [id,name,age,body,styles,looking,bio,pos] of PEOPLE){
  uid[id]=id+'QA0000000000000000000';
  await auth.deleteUser(uid[id]).catch(()=>{});
  await auth.createUser({uid:uid[id],email:id+'@qa.ferv',password:'qa-ferv-123',displayName:name});
  await db.doc('users/'+uid[id]).set({email:id+'@qa.ferv',birthDate:Timestamp.fromDate(new Date(2026-age,0,1)),adultSelfDeclared:true,termsAcceptedAt:FieldValue.serverTimestamp(),createdAt:FieldValue.serverTimestamp()});
  await db.doc('profiles/'+uid[id]).set({displayName:name,age,photoURL:'https://localhost:'+PORT+'/qa/photos/'+id+'.jpg',bio,heightCm:178,weightKg:76,bodyType:body,styles,lookingFor:looking,interests:['#academia','#praia'],visible:true,updatedAt:FieldValue.serverTimestamp()});
  await db.doc('discoveries/'+uid[id]).set({geohash:geohashForLocation(pos,9),updatedAt:Timestamp.now()});
 }
 const t=(m)=>Timestamp.fromMillis(Date.now()-m*60000);
 const rel=(kind,a,b,extra={})=>db.doc(kind+'/'+uid[a]+':'+uid[b]).set({from:uid[a],to:uid[b],createdAt:t(30),updatedAt:t(5),...extra});
 await rel('requests','bruno','teste',{status:'accepted'});await rel('requests','teste','rafael',{status:'accepted'});await rel('requests','carlos','teste',{status:'accepted'});
 await rel('requests','lucas','teste',{status:'pending'});await rel('requests','pedro','teste',{status:'pending'});
 for(const p of ['rafael','diego','carlos','thiago'])await rel('likes',p,'teste');
 await rel('likes','teste','rafael');await rel('likes','teste','bruno');
 await db.doc('users/'+uid.teste+'/favorites/'+uid.diego).set({createdAt:FieldValue.serverTimestamp()});
 await db.collection('albums').doc('qaAlbumPraia').set({owner:uid.teste,title:'Praia',archived:false,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
 await db.collection('albums').doc('qaAlbumBruno').set({owner:uid.bruno,title:'Viagem',archived:false,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
 await db.doc('albumShares/'+uid.bruno+':qaAlbumBruno:'+uid.teste).set({owner:uid.bruno,viewer:uid.teste,albumId:'qaAlbumBruno',expiresAt:Timestamp.fromMillis(Date.now()+7*86400000),createdAt:FieldValue.serverTimestamp()});
 console.log('QA seed ok');
}
async function main(){
 await seed();
 const handle=createAdminHandler({auth,db,messaging:{send:async()=>'qa'},enabled:true,allowedOrigins:[ORIGIN]});
 https.createServer({cert:fs.readFileSync(path.join(dir,'cert.pem')),key:fs.readFileSync(path.join(dir,'key.pem'))},(req,res)=>{
  if(req.url.startsWith('/qa/photos/')){const f=path.join(dir,'photos',path.basename(req.url));if(fs.existsSync(f)){res.setHeader('Content-Type','image/jpeg');res.setHeader('Access-Control-Allow-Origin','*');return fs.createReadStream(f).pipe(res);}res.statusCode=404;return res.end();}
  return handle(req,res);
 }).listen(PORT,()=>console.log('QA server https://localhost:'+PORT));
}
main().catch(e=>{console.error(e);process.exit(1);});
