'use strict';
// Run behind an HTTPS reverse proxy on an approved host with a continuous process.
// No privileged credentials are present in the repository.
// Configuration is validated before Firebase Admin is loaded, so a disabled gate,
// a missing project or a credential from another project never reaches the network.
const {loadConfig,createRuntime}=require('./config.cjs');
const config=loadConfig(process.env);
const http=require('node:http');
const handle=createRuntime(config);
const port=Number(process.env.PORT??8080);
const server=http.createServer(handle);
// Bound slow or stalled clients; request bodies are already capped by the handler.
server.requestTimeout=30000;server.headersTimeout=15000;server.keepAliveTimeout=5000;
server.listen(port,'0.0.0.0',()=>console.log('FERV chat service listening'));

// Best-effort durable outbox retry while the approved Node host is running.
// FCM itself delivers notification payloads while Android is backgrounded.
let draining=false,lastRetention=0;setInterval(()=>{if(draining)return;draining=true;const cleanup=Date.now()-lastRetention>=300000;if(cleanup)lastRetention=Date.now();void Promise.allSettled([handle.drainPush(),handle.drainCalls(),handle.drainDeletion(),...(cleanup?[handle.drainRetention()]:[])]).finally(()=>{draining=false;});},60000).unref();
