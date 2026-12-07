'use strict';
// Run behind an HTTPS reverse proxy on an approved free host.
// No privileged credentials are present in the repository.
// Configuration is validated before Firebase Admin is loaded, so a disabled gate,
// a missing project or a credential from another project never reaches the network.
const enabled=process.env.FERV_CHAT_V3_ENABLED==='true';
if(!enabled)throw new Error('Chat V3 disabled: complete deployment and security checks first');
const projectId=process.env.FERV_FIREBASE_PROJECT_ID;
if(!projectId)throw new Error('Firebase project ID required');
const raw=process.env.FERV_CHAT_V3_SERVICE_ACCOUNT_JSON;
let account=null;
if(raw){account=JSON.parse(raw);if(account?.project_id!==projectId)throw new Error('Service account belongs to a different Firebase project');}
const origins=(process.env.FERV_CHAT_V3_ALLOWED_ORIGINS??'').split(',').map(s=>s.trim()).filter(Boolean);
if(origins.some(x=>!x.startsWith('https://')||new URL(x).origin!==x))throw new Error('Only exact HTTPS origins are allowed');
const http=require('node:http');
const {initializeApp,applicationDefault,cert}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore}=require('firebase-admin/firestore');
const {getMessaging}=require('firebase-admin/messaging');
const {createAdminHandler}=require('./admin-handler.cjs');
const credential=account?cert(account):applicationDefault();
const app=initializeApp({credential,projectId});
const handle=createAdminHandler({auth:getAuth(app),db:getFirestore(app),messaging:getMessaging(app),enabled,allowedOrigins:origins,deletionEnabled:process.env.FERV_ACCOUNT_DELETION_ENABLED==='true'});
const port=Number(process.env.PORT??8080);
const server=http.createServer(handle);
// Bound slow or stalled clients; request bodies are already capped by the handler.
server.requestTimeout=30000;server.headersTimeout=15000;server.keepAliveTimeout=5000;
server.listen(port,'0.0.0.0',()=>console.log('FERV chat service listening'));

// Best-effort durable outbox retry while the approved Node host is running.
// FCM itself delivers notification payloads while Android is backgrounded.
let draining=false,lastRetention=0;setInterval(()=>{if(draining)return;draining=true;const cleanup=Date.now()-lastRetention>=300000;if(cleanup)lastRetention=Date.now();void Promise.allSettled([handle.drainPush(),handle.drainCalls(),handle.drainDeletion(),...(cleanup?[handle.drainRetention()]:[])]).finally(()=>{draining=false;});},60000).unref();
