import {openMediaCall} from './callMediaCommon';
import type {Stream,CallPeer} from './callMediaTypes';
import type {CallMode} from './callProtocol';
const adapter={getMedia:async(mode:CallMode)=>await navigator.mediaDevices.getUserMedia({audio:true,video:mode==='video'}) as unknown as Stream,peer:()=>new RTCPeerConnection({iceServers:[]}) as unknown as ReturnType<Parameters<typeof openMediaCall>[0]['peer']>,description:(d:RTCSessionDescriptionInit)=>d};
async function trial(mode:CallMode){
 const ac=new AbortController();let a:CallPeer|undefined,b:CallPeer|undefined,ra:Stream|null=null,rb:Stream|null=null;
 const wait=async(fn:()=>boolean)=>{const end=Date.now()+20000;while(!fn()){if(Date.now()>end)throw Error('Media connection timeout');await new Promise(r=>setTimeout(r,100));}};
 try{
  a=await openMediaCall(adapter,mode,ac.signal,s=>{ra=s;},()=>{});b=await openMediaCall(adapter,mode,ac.signal,s=>{rb=s;},()=>{});
  const offer=await a.offer(),answer=await b.answer(offer);await a.applyAnswer(answer);
  await wait(()=>a!.connectionState==='connected'&&b!.connectionState==='connected'&&!!ra&&!!rb);
  await wait(()=>!!ra?.getAudioTracks().length&&!!rb?.getAudioTracks().length&&(mode==='audio'||!!ra?.getVideoTracks().length&&!!rb?.getVideoTracks().length));
  a.setMic(false);if(a.local.getAudioTracks().some(t=>t.enabled))throw Error('Mute failed');
  a.setMic(true);if(a.local.getAudioTracks().some(t=>!t.enabled))throw Error('Unmute failed');
  if(mode==='video'){a.setCamera(false);if(a.local.getVideoTracks().some(t=>t.enabled))throw Error('Camera off failed');a.setCamera(true);}
  else if(a.local.getVideoTracks().length||b.local.getVideoTracks().length)throw Error('Audio call acquired camera');
  const tracks=[...a.local.getTracks(),...b.local.getTracks()];ac.abort();
  if(tracks.some(t=>(t as unknown as MediaStreamTrack).readyState!=='ended'))throw Error('Tracks leaked');
  return true;
 }finally{ac.abort();a?.close();b?.close();}
}
(globalThis as any).runFervCalls=async()=>await trial('audio')&&await trial('video');
