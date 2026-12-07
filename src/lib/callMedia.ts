import {PermissionsAndroid,Platform} from 'react-native';
import {mediaDevices,RTCPeerConnection,RTCSessionDescription} from 'react-native-webrtc';
import {openMediaCall} from './callMediaCommon';
import type {OpenCallMedia,Stream} from './callMediaTypes';
export const openCallMedia:OpenCallMedia=(mode,signal,onRemote,onState)=>openMediaCall({
 getMedia:async mode=>{
  if(Platform.OS==='android'){
   const list=[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,...(mode==='video'?[PermissionsAndroid.PERMISSIONS.CAMERA]:[])];
   const granted=await PermissionsAndroid.requestMultiple(list);if(list.some(p=>granted[p]!==PermissionsAndroid.RESULTS.GRANTED))throw Error('Permissão de câmera ou microfone não concedida.');
  }
  if(signal.aborted)throw Error('Chamada cancelada.');
  return await mediaDevices.getUserMedia({audio:true,video:mode==='video'?{facingMode:'user',width:640,height:480,frameRate:24}:false}) as unknown as Stream;
 },
 peer:()=>new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]}) as unknown as Parameters<typeof openMediaCall>[0]['peer'] extends ()=>infer P?P:never,
 description:d=>new RTCSessionDescription(d)
},mode,signal,onRemote,onState);
