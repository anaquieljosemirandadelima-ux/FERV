'use strict';
const {createPublicKey,verify}=require('node:crypto');
const {sha}=require('./push.cjs');
const check=(v,m)=>{if(!v)throw Error(m);};
const uid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const id=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const relation=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}:[A-Za-z0-9_-]{1,128}$/.test(v);
const sdp=v=>typeof v==='string'&&v.length>=10&&v.length<=24000&&v.startsWith('v=0')&&/^[\t\r\n\x20-\x7e]+$/.test(v);
const proof=v=>typeof v==='string'&&/^[a-f0-9]{128}$/.test(v);
const exact=(p,k)=>check(p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).sort().join(',')===[...k].sort().join(','),'Invalid call fields');
const callPath=id=>'chatV3Calls/'+id;
const slotPath=uid=>'chatV3CallSlots/'+uid;
const markerPath=uid=>'chatV3CallInvites/'+uid;
const RING=60000,LEASE=90000,MAX_DURATION=30*60000;
function validate(op,p){
 if(op==='callStart'){exact(p,['callId','requestId','targetUid','targetDevice','mode','offer','proof']);check(id(p.callId)&&relation(p.requestId)&&uid(p.targetUid)&&id(p.targetDevice)&&['audio','video'].includes(p.mode)&&sdp(p.offer)&&proof(p.proof),'Invalid call offer');}
 else if(op==='callAccept'){exact(p,['callId','answer','proof']);check(id(p.callId)&&sdp(p.answer)&&proof(p.proof),'Invalid call answer');}
 else if(op==='callPoll'||op==='callEnd'||op==='callDecline'){exact(p,['callId']);check(id(p.callId),'Invalid call ID');}
 else return false;
 return true;
}
function proofText(c,kind,value){return Buffer.from(JSON.stringify(['ferv-call-v1',kind,c.callId,c.requestId,c.caller,c.callerDevice,c.callee,c.calleeDevice,c.mode,value]));}
function verifyProof(c,kind,value,signature,key){
 check(typeof key==='string'&&/^[a-f0-9]{64}$/.test(key),'Missing device key');
 const publicKey=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(key,'hex')]),format:'der',type:'spki'});
 check(verify(null,proofText(c,kind,value),publicKey,Buffer.from(signature,'hex')),'Invalid call signature');
}
function status(c,time){
 if(!c)return 'ended';
 if(c.state==='ringing'&&c.expiresAt<=time)return 'missed';
 if(c.state==='accepted'&&(c.expiresAt<=time||c.callerAt+LEASE<=time||c.calleeAt+LEASE<=time))return 'ended';
 return c.state;
}
const live=(c,time)=>['ringing','accepted'].includes(status(c,time));
async function authorized(tx,c){
 check(!await tx.get('accountRestrictions/'+c.caller)&&!await tx.get('accountRestrictions/'+c.callee),'Contact restricted');
 const contact=await tx.get('requests/'+c.requestId);
 check(contact&&contact.status==='accepted'&&((contact.from===c.caller&&contact.to===c.callee)||(contact.to===c.caller&&contact.from===c.callee)),'Contact not accepted');
 check(!await tx.get('users/'+c.caller+'/blocks/'+c.callee)&&!await tx.get('users/'+c.callee+'/blocks/'+c.caller),'Contact blocked');
 const a=await tx.get('chatV3Accounts/'+c.caller+'/devices/'+c.callerDevice),b=await tx.get('chatV3Accounts/'+c.callee+'/devices/'+c.calleeDevice);
 check(a?.active===true&&b?.active===true&&a.protocolIdentity&&b.protocolIdentity,'Call device unavailable');return {a,b};
}
function view(c,time){const state=status(c,time);return {...c,state,offer:state==='ringing'||state==='accepted'?c.offer:null,answer:state==='accepted'?c.answer:null};}
function markers(tx,c,state,time){for(const u of [c.caller,c.callee])tx.set(markerPath(u),{callId:c.callId,requestId:c.requestId,other:u===c.caller?c.callee:c.caller,deviceId:u===c.caller?c.callerDevice:c.calleeDevice,incoming:u===c.callee,mode:c.mode,state,expiresAt:state==='ringing'?c.expiresAt:time});}
async function execute({tx,uid:actor,actorId,operation:op,payload:p,time}){
 const path=callPath(p.callId),old=await tx.get(path);
 if(op==='callStart'){
  check(p.targetUid!==actor,'Cannot call self');
  const c={callId:p.callId,requestId:p.requestId,caller:actor,callerDevice:actorId,callee:p.targetUid,calleeDevice:p.targetDevice,mode:p.mode,offer:p.offer,offerProof:p.proof,answer:null,answerProof:null,state:'ringing',createdAt:time,expiresAt:time+RING,callerAt:time,calleeAt:0,acceptedAt:null,endedAt:null};
  const {a}=await authorized(tx,c);verifyProof(c,'offer',p.offer,p.proof,a.signingPublicKey);
  if(old){check(old.caller===actor&&old.callerDevice===actorId&&old.offerProof===p.proof,'Call ID collision');return view(old,time);}
  const s=await tx.get(slotPath(c.caller)),t=await tx.get(slotPath(c.callee));
  for(const slot of [s,t])if(slot?.callId)check(!live(await tx.get(callPath(slot.callId)),time),'Account busy');
  check(!s?.lastStart||time-s.lastStart>=8000,'Call rate limit');
  tx.create(path,c);tx.set(slotPath(c.caller),{callId:c.callId,lastStart:time});tx.set(slotPath(c.callee),{callId:c.callId,lastStart:t?.lastStart??0});markers(tx,c,'ringing',time);
  const job=sha('call:'+c.callId);
  tx.create('chatV3PushJobs/'+job,{target:c.callee,actor:c.caller,requestId:c.requestId,kind:'call',status:'pending',createdAt:time,attempts:0});
  tx.create('users/'+c.callee+'/activity/call:'+c.callId,{actor:c.caller,kind:'call',requestId:c.requestId,createdAt:time});
  return {...view(c,time),pushJob:job};
 }
 check(old,'Call unavailable');
 const caller=old.caller===actor&&old.callerDevice===actorId,callee=old.callee===actor&&old.calleeDevice===actorId;
 check(caller||callee,'Call access denied');
 const current=status(old,time);
 if(op==='callEnd'||op==='callDecline'){
  check(op!=='callDecline'||callee,'Only recipient can decline');
  if(!live(old,time))return view(old,time);
  const next=op==='callDecline'&&current==='ringing'?'declined':'ended';
  const s=await tx.get(slotPath(old.caller)),t=await tx.get(slotPath(old.callee));
  const ended={...old,state:next,offer:null,answer:null,endedAt:time};tx.set(path,ended);
  // Never overwrite a newer invite.
  if(s?.callId===old.callId&&t?.callId===old.callId)markers(tx,ended,next,time);
  return view(ended,time);
 }
 const {b}=await authorized(tx,old);
 if(op==='callAccept'){
  check(callee&&current==='ringing','Call not ringing');
  verifyProof(old,'answer',p.answer,p.proof,b.signingPublicKey);
  const next={...old,state:'accepted',answer:p.answer,answerProof:p.proof,acceptedAt:time,callerAt:time,calleeAt:time,expiresAt:time+MAX_DURATION};
  tx.set(path,next);markers(tx,next,'accepted',time);return view(next,time);
 }
 if(op==='callPoll'){
  if(current==='accepted'){const next={...old,[caller?'callerAt':'calleeAt']:time};tx.set(path,next);return view(next,time);}
  return view(old,time);
 }
 throw Error('Unsupported call operation');
}
module.exports={validate,execute,proofText,status};
