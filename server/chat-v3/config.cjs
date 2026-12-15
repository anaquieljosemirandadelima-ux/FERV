'use strict';
// Shared runtime configuration for the long-running server (start.cjs) and the
// Vercel Functions adapter (api/). Validated before Firebase Admin is loaded.
function loadConfig(env){
 if(env.FERV_CHAT_V3_ENABLED!=='true')throw new Error('Chat V3 disabled: complete deployment and security checks first');
 const projectId=env.FERV_FIREBASE_PROJECT_ID;
 if(!projectId)throw new Error('Firebase project ID required');
 const raw=env.FERV_CHAT_V3_SERVICE_ACCOUNT_JSON;
 let account=null;
 if(raw){account=JSON.parse(raw);if(account?.project_id!==projectId)throw new Error('Service account belongs to a different Firebase project');}
 const origins=(env.FERV_CHAT_V3_ALLOWED_ORIGINS??'').split(',').map(s=>s.trim()).filter(Boolean);
 if(origins.some(x=>!x.startsWith('https://')||new URL(x).origin!==x))throw new Error('Only exact HTTPS origins are allowed');
 return {enabled:true,projectId,account,origins,deletionEnabled:env.FERV_ACCOUNT_DELETION_ENABLED==='true'};
}
// Lazily creates Firebase Admin and the request handler once per process.
function createRuntime(config){
 const {initializeApp,applicationDefault,cert,getApps}=require('firebase-admin/app');
 const {getAuth}=require('firebase-admin/auth');
 const {getFirestore}=require('firebase-admin/firestore');
 const {getMessaging}=require('firebase-admin/messaging');
 const {createAdminHandler}=require('./admin-handler.cjs');
 const app=getApps().find(a=>a.name==='ferv-chat-v3')??initializeApp({credential:config.account?cert(config.account):applicationDefault(),projectId:config.projectId},'ferv-chat-v3');
 // REST em vez de gRPC: o servidor não usa escuta em tempo real, e sem carregar o gRPC a partida a frio cai vários segundos.
 // No emulador o modo REST exige credencial padrão do Google; lá fica o gRPC.
 const db=getFirestore(app);if(!process.env.FIRESTORE_EMULATOR_HOST)try{db.settings({preferRest:true});}catch{/* já configurado nesta instância */}
 return createAdminHandler({auth:getAuth(app),db,messaging:getMessaging(app),enabled:true,allowedOrigins:config.origins,deletionEnabled:config.deletionEnabled});
}
module.exports={loadConfig,createRuntime};
