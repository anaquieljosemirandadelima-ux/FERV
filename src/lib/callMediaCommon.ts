import type {CallMode} from './callProtocol';
import type {CallPeer,Stream} from './callMediaTypes';
type PC={
 iceGatheringState:string;connectionState:string;localDescription:{sdp?:string}|null;
 addTrack:(track:any,stream:any)=>unknown;createOffer:()=>Promise<any>;createAnswer:()=>Promise<any>;
 setLocalDescription:(d:any)=>Promise<void>;setRemoteDescription:(d:any)=>Promise<void>;
 addEventListener:(n:string,fn:(e:any)=>void)=>void;removeEventListener:(n:string,fn:(e:any)=>void)=>void;close:()=>void;
};
type Adapter={getMedia:(mode:CallMode)=>Promise<Stream>;peer:()=>PC;description:(d:{type:'offer'|'answer';sdp:string})=>unknown};
const check=(s:AbortSignal)=>{if(s.aborted)throw Error('Chamada cancelada.');};
export async function openMediaCall(a:Adapter,mode:CallMode,signal:AbortSignal,onRemote:(s:Stream)=>void,onState:(s:string)=>void):Promise<CallPeer>{
 check(signal);const local=await a.getMedia(mode);if(signal.aborted){local.getTracks().forEach(t=>t.stop());check(signal);}
 let pc:PC;
 try{pc=a.peer();}catch(e){local.getTracks().forEach(t=>t.stop());throw e;}
 let remote:Stream|null=null,closed=false,answered=false;
 const onTrack=(e:any)=>{if(closed)return;const s=e.streams?.[0] as Stream|undefined;if(s){remote=s;onRemote(s);}};
 const onConnection=()=>{if(!closed)onState(pc.connectionState);};
 const close=()=>{if(closed)return;closed=true;signal.removeEventListener('abort',close);pc.removeEventListener('track',onTrack);pc.removeEventListener('connectionstatechange',onConnection);local.getTracks().forEach(t=>t.stop());remote?.getTracks().forEach(t=>t.stop());pc.close();};
 signal.addEventListener('abort',close,{once:true});
 try{for(const t of local.getTracks())pc.addTrack(t,local);pc.addEventListener('track',onTrack);pc.addEventListener('connectionstatechange',onConnection);check(signal);}
 catch(e){close();throw e;}
 async function gather(){
  check(signal);const until=Date.now()+18000;
  while(pc.iceGatheringState!=='complete'){check(signal);if(Date.now()>=until)throw Error('Não foi possível preparar a conexão direta.');await new Promise(r=>setTimeout(r,100));}
  check(signal);const s=pc.localDescription?.sdp;if(!s)throw Error('Sinalização de chamada indisponível.');return s;
 }
 return {local,get remote(){return remote;},get connectionState(){return pc.connectionState;},offer:async()=>{check(signal);await pc.setLocalDescription(await pc.createOffer());return gather();},answer:async offer=>{check(signal);await pc.setRemoteDescription(a.description({type:'offer',sdp:offer}));await pc.setLocalDescription(await pc.createAnswer());return gather();},applyAnswer:async answer=>{check(signal);if(answered)return;await pc.setRemoteDescription(a.description({type:'answer',sdp:answer}));answered=true;},setMic:on=>local.getAudioTracks().forEach(t=>{t.enabled=on;}),setCamera:on=>local.getVideoTracks().forEach(t=>{t.enabled=on;}),close};
}
