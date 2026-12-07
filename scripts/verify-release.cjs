'use strict';
// This is a prerequisite check, not proof of authenticated end-to-end operation.
function releaseConfig(env){
 if(env.EXPO_PUBLIC_FIREBASE_PROJECT_ID!=='fervo-c7b72')throw Error('Wrong Firebase project.');
 if(env.EXPO_PUBLIC_FERV_CHAT_V3_ENABLED!=='true')throw Error('Secure chat must be enabled in the final APK.');
 const raw=env.EXPO_PUBLIC_FERV_CHAT_V3_URL;
 let u;try{u=new URL(raw);}catch{throw Error('Configure the public HTTPS relay URL.');}
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/'||u.port||u.hostname==='localhost'||u.hostname.endsWith('.local')||u.hostname.endsWith('.localhost'))throw Error('Use an exact public HTTPS relay origin.');
 if(/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)||u.hostname.startsWith('['))throw Error('Use a public DNS hostname for the relay.');
 return u.origin;
}
async function probe(origin,fetcher=fetch){
 for(const path of ['/issue','/execute','/push/register','/privacy/delete-request','/discovery/nearby']){
  const response=await fetcher(origin+path,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',redirect:'error',signal:AbortSignal.timeout(12000)});
  if(response.status!==401)throw Error('Relay unavailable or anonymous authorization check failed: '+path+' ('+response.status+').');
 }
}
if(require.main===module){
 (async()=>{const origin=releaseConfig(process.env);if(process.argv.includes('--probe'))await probe(origin);console.log('Release prerequisites passed; authenticated/device tests are still required.');})().catch(e=>{console.error(e.message);process.exitCode=1;});
}
module.exports={releaseConfig,probe};
