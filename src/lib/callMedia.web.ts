import {openMediaCall} from './callMediaCommon';
import type {OpenCallMedia,Stream} from './callMediaTypes';
export const openCallMedia:OpenCallMedia=(mode,signal,onRemote,onState)=>openMediaCall({
 getMedia:async mode=>{
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw Error('Câmera e microfone exigem HTTPS.');
  if(signal.aborted)throw Error('Chamada cancelada.');
  return await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:mode==='video'?{facingMode:'user',width:640,height:480}:false}) as unknown as Stream;
 },
 peer:()=>new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]}) as unknown as ReturnType<Parameters<typeof openMediaCall>[0]['peer']>,
 description:d=>d
},mode,signal,onRemote,onState);
