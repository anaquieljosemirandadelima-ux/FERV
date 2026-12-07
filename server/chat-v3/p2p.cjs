'use strict';
const check=(v,m)=>{if(!v)throw Error(m);};
const uid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const id=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const relation=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}:[A-Za-z0-9_-]{1,128}$/.test(v);
const exact=(p,k)=>check(p&&Object.keys(p).sort().join(',')===[...k].sort().join(','),'Invalid P2P fields');
const sdp=v=>typeof v==='string'&&v.length>=10&&v.length<=24000&&v.startsWith('v=0')&&!v.includes('\0');
const ttl=180000;
function validate(op,p){
 if(op==='p2pOffer'){exact(p,['mediaId','requestId','targetUid','targetDevice','offer']);check(id(p.mediaId)&&relation(p.requestId)&&uid(p.targetUid)&&id(p.targetDevice)&&sdp(p.offer),'Invalid P2P offer');}
 else if(op==='p2pAnswer'){exact(p,['owner','mediaId','answer']);check(uid(p.owner)&&id(p.mediaId)&&sdp(p.answer),'Invalid P2P answer');}
 else if(op==='p2pRead'||op==='p2pClose'){exact(p,['owner','mediaId']);check(uid(p.owner)&&id(p.mediaId),'Invalid P2P session');}
 else return false;return true;
}
async function authorized(tx,owner,viewer,requestId,sourceDevice,targetDevice){
 check(!await tx.get('accountRestrictions/'+owner)&&!await tx.get('accountRestrictions/'+viewer),'Contact restricted');
 const r=await tx.get('requests/'+requestId);
 check(r&&r.status==='accepted'&&((r.from===owner&&r.to===viewer)||(r.from===viewer&&r.to===owner)),'Contact not accepted');
 check(!await tx.get('users/'+owner+'/blocks/'+viewer)&&!await tx.get('users/'+viewer+'/blocks/'+owner),'Contact blocked');
 const a=await tx.get('chatV3Accounts/'+owner+'/devices/'+sourceDevice),b=await tx.get('chatV3Accounts/'+viewer+'/devices/'+targetDevice);
 check(a?.active===true&&b?.active===true,'Device revoked');
}
async function execute({tx,uid:actor,actorId,operation:op,payload:p,time}){
 const owner=p.owner??actor,path='chatV3P2P/'+owner+'/sessions/'+p.mediaId,old=await tx.get(path);
 if(op==='p2pOffer'){
  await authorized(tx,actor,p.targetUid,p.requestId,actorId,p.targetDevice);
  check(!old||old.closed||old.expiresAt<=time,'P2P session already active');
  tx.set(path,{owner,sourceDevice:actorId,targetUid:p.targetUid,targetDevice:p.targetDevice,requestId:p.requestId,offer:p.offer,answer:null,closed:false,expiresAt:time+ttl});
  return {expiresAt:time+ttl};
 }
 check(old&&!old.closed&&old.expiresAt>time,'P2P session unavailable');
 const source=owner===actor&&old.sourceDevice===actorId,target=old.targetUid===actor&&old.targetDevice===actorId;
 check(source||target,'P2P access denied');
 await authorized(tx,owner,old.targetUid,old.requestId,old.sourceDevice,old.targetDevice);
 if(op==='p2pRead')return {offer:old.offer,answer:old.answer,expiresAt:old.expiresAt,requestId:old.requestId,sourceDevice:old.sourceDevice,targetDevice:old.targetDevice};
 if(op==='p2pAnswer'){check(target&&!old.answer,'P2P answer denied');tx.set(path,{...old,answer:p.answer});return {ok:true};}
 tx.set(path,{...old,offer:null,answer:null,closed:true});return {ok:true};
}
module.exports={validate,execute};
