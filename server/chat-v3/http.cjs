'use strict';
// Explicitly gated HTTP adapter. Supply a real Firebase Admin authority at deployment.
// Do not activate until rate limiting, secure local store, discovery and audit are complete.
const MAX_BODY=240000;
function handler(service,{enabled=false,allowedOrigins=[],rateLimit,push,moderation,discovery,warm,albums}={}){
 if(enabled&&typeof rateLimit!=='function')throw new Error('Rate limiter required');
 return async function(req,res){
  const origin=req.headers.origin;
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Vary','Origin');
  const send=(status,data)=>{res.statusCode=status;res.end(JSON.stringify(data));};
  if(origin&&!allowedOrigins.includes(origin))return send(403,{error:'Forbidden'});
  if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');}
  if(req.method==='OPTIONS'){res.statusCode=204;return res.end();}
  if(!enabled)return send(503,{error:'Chat V3 not enabled'});
  // Sem login e sem dados: só acorda o servidor e devolve a hora dele (o app usa para o Online e o visto por último).
  if(req.url==='/warm'&&req.method==='GET'){if(warm)await warm();return send(200,{now:Date.now()});}
  if(req.method!=='POST')return send(405,{error:'Method not allowed'});
  if(!['/issue','/execute','/call','/push/register','/push/social','/moderation/list','/moderation/review','/moderation/privacy','/privacy/delete-request','/discovery/nearby','/albums/counts'].includes(req.url))return send(404,{error:'Not found'});
  const token=/^Bearer ([^\s]+)$/.exec(req.headers.authorization??'')?.[1];
  if(!token)return send(401,{error:'Authentication required'});
  if(!String(req.headers['content-type']??'').startsWith('application/json'))return send(415,{error:'JSON required'});
  let allowed;
  // Invalid, expired or revoked ID tokens are an authentication failure, not a bad request.
  try{allowed=await rateLimit(req,token);}catch(e){return String(e?.code??'').startsWith('auth/')?send(401,{error:'Authentication required'}):send(503,{error:'Service unavailable'});}
  if(!allowed)return send(429,{error:'Try again later'});
  try{
   let input;
   if(req.body!==undefined){
    const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
    if(Buffer.byteLength(raw)>MAX_BODY)return send(413,{error:'Request too large'});
    input=JSON.parse(raw);
   }else{
    const parts=[];let size=0;
    for await(const chunk of req){size+=Buffer.byteLength(chunk);if(size>MAX_BODY)return send(413,{error:'Request too large'});parts.push(Buffer.from(chunk));}
    input=JSON.parse(Buffer.concat(parts).toString('utf8'));
   }
   if(req.url==='/discovery/nearby'){
    if(!discovery)return send(503,{error:'Discovery unavailable'});
    const result=await discovery.nearby(token,input);
    return result.rateLimited?send(429,{error:'Try again later'}):send(200,{rows:result.rows});
   }
   if(req.url.startsWith('/moderation/')||req.url==='/privacy/delete-request'){
    if(!moderation)return send(503,{error:'Administration unavailable'});
    const method={'/moderation/list':'list','/moderation/review':'review','/moderation/privacy':'listPrivacy','/privacy/delete-request':'requestDeletion'}[req.url];
    return send(200,await moderation[method](token,input));
   }
   if(req.url==='/push/register'||req.url==='/push/social'){
    if(!push)return send(503,{error:'Push unavailable'});
    const result=await (req.url==='/push/register'?push.register(token,input):push.social(token,input));
    return result?.rateLimited?send(429,{error:'Try again later'}):send(200,result);
   }
   if(req.url==='/albums/counts'){
    if(!albums)return send(503,{error:'Albums unavailable'});
    return send(200,await albums.counts(token,input));
   }
   const result=req.url==='/issue'?await service.issue(token,input.operation,input.actor,input.payload):req.url==='/call'?await service.direct(token,input.challenge,input.payload,input.signature,input.newSignature):await service.execute(token,input.challengeId,input.payload,input.signature,input.newSignature);
   // Notificação depois da resposta quando a plataforma permite (Vercel waitUntil): o envio não espera o FCM.
   if(result?.pushJob&&push){const job=push.dispatch(result.pushJob).catch(()=>{});if(!later(job))await job;}
   return send(200,result);
  }catch{return send(400,{error:'Request refused'});}
 };
}
// Vercel: roda trabalho depois de responder (sem custo extra). Fora da Vercel devolve false e o chamador espera.
function later(promise){const ctx=globalThis[Symbol.for('@vercel/request-context')]?.get?.();if(typeof ctx?.waitUntil!=='function')return false;ctx.waitUntil(promise);return true;}
module.exports={handler,later};
