import nacl from 'tweetnacl';
import {unhex} from './chatCrypto';
import {decode64} from './mediaCrypto';
export type CallMode='audio'|'video';
export type CallStatus='ringing'|'accepted'|'declined'|'ended'|'missed';
export type CallContext={callId:string;requestId:string;caller:string;callerDevice:string;callee:string;calleeDevice:string;mode:CallMode};
export type CallState=CallContext & {state:CallStatus;offer:string|null;answer:string|null;offerProof:string;answerProof:string|null;createdAt:number;expiresAt:number;acceptedAt:number|null;endedAt:number|null};
export type CallInvite={callId:string;requestId:string;other:string;deviceId:string;incoming:boolean;mode:CallMode;state:CallStatus;expiresAt:number};
export function callProofText(c:CallContext,kind:'offer'|'answer',sdp:string){
 if(!/^[\t\r\n\x20-\x7e]+$/.test(sdp)||sdp.length>24000)throw Error('Sinalização inválida.');
 return Uint8Array.from(JSON.stringify(['ferv-call-v1',kind,c.callId,c.requestId,c.caller,c.callerDevice,c.callee,c.calleeDevice,c.mode,sdp]),v=>v.charCodeAt(0));
}
export function verifyCallProof(c:CallContext,kind:'offer'|'answer',sdp:string,signature:string,publicKey:string){
 if(!nacl.sign.detached.verify(callProofText(c,kind,sdp),unhex(signature,64),decode64(publicKey)))throw Error('Identidade da chamada não confere.');
}
export function activeInvite(x:unknown,now=Date.now()):x is CallInvite{
 if(!x||typeof x!=='object')return false;const p=x as CallInvite;
 return p.incoming===true&&p.state==='ringing'&&p.expiresAt>now&&p.expiresAt<=now+90000&&/^[a-f0-9]{32}$/.test(p.callId)&&/^[a-f0-9]{32}$/.test(p.deviceId)&&/^[A-Za-z0-9_-]{1,128}:[A-Za-z0-9_-]{1,128}$/.test(p.requestId)&&/^[A-Za-z0-9_-]{1,128}$/.test(p.other)&&['audio','video'].includes(p.mode);
}
