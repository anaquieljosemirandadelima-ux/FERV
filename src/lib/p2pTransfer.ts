import {newPeer} from './p2pPeer';
import {directFrame,directCollector,DIRECT_CHUNK} from './p2pFrames';
import type {Channel,Peer} from './p2pTypes';
import type {ChatV3Runtime} from './chatV3Runtime';
import type {MediaPointer} from './mediaCrypto';
const DEADLINE=150000;
function check(signal:AbortSignal,deadline:number){if(signal.aborted)throw Error('Transferência cancelada.');if(Date.now()>=deadline)throw Error('Tempo limite da conexão direta. Use o envio cifrado pelo servidor.');}
const wait=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
async function until(test:()=>boolean,signal:AbortSignal,deadline:number,ms=100){while(!test()){check(signal,deadline);await wait(ms);}check(signal,deadline);}
async function gather(peer:Peer,signal:AbortSignal,deadline:number){
 await until(()=>peer.connection.iceGatheringState==='complete',signal,Math.min(deadline,Date.now()+18000));const s=peer.connection.localDescription?.sdp;if(!s)throw Error('Sinalização indisponível.');return s;
}
export async function sendDirect(rt:ChatV3Runtime,requestId:string,peerUid:string,media:MediaPointer,signal:AbortSignal,progress:(v:number)=>void,peerFactory:()=>Peer=newPeer){
 const peer=peerFactory(),pc=peer.connection,deadline=Date.now()+DEADLINE;
 const channel=pc.createDataChannel('ferv-encrypted-file');let ack=false,failed=false,offered=false;
 const onMessage=(e:any)=>{if(e.data==='ferv-complete:'+media.digest)ack=true;};
 const onError=()=>{failed=true;};channel.addEventListener('message',onMessage);channel.addEventListener('error',onError);
 try{
  const data=await rt.directData(media);
  await pc.setLocalDescription(await pc.createOffer());const offer=await gather(peer,signal,deadline);
  await rt.p2pOffer(requestId,peerUid,media,offer);offered=true;
  let answer:string|null=null;while(!answer){check(signal,deadline);const s=await rt.p2pRead(media);answer=s.answer;if(!answer)await wait(2000);}
  await pc.setRemoteDescription(peer.description({type:'answer',sdp:answer}));
  await until(()=>channel.readyState==='open'||failed,signal,deadline);
  if(failed)throw Error('Canal direto indisponível.');
  // Recheck server authorization immediately before starting the transfer.
  await rt.p2pRead(media);
  for(let i=0;i<Math.ceil(data.length/DIRECT_CHUNK);i++){
   await until(()=>channel.bufferedAmount<128*1024||failed,signal,deadline);
   if(failed||channel.readyState!=='open')throw Error('Canal direto interrompido.');
   channel.send(directFrame(data,i));progress(Math.min(.99,(i+1)*DIRECT_CHUNK/data.length));
  }
  channel.send(JSON.stringify({type:'finish'}));await until(()=>ack||failed,signal,deadline);
  if(!ack)throw Error('O outro aparelho não confirmou o arquivo.');
  progress(1);
 }finally{channel.removeEventListener('message',onMessage);channel.removeEventListener('error',onError);channel.close();pc.close();if(offered)await rt.p2pClose(media).catch(()=>{});}
}
export async function receiveDirect(rt:ChatV3Runtime,requestId:string,peerUid:string,media:MediaPointer,signal:AbortSignal,progress:(v:number)=>void){
 const peer=newPeer(),pc=peer.connection,deadline=Date.now()+DEADLINE;let channel:Channel|undefined,done=false,failure:unknown=null,receiving=false;
 const collector=directCollector(media.bytes+40,media.digest);
 const onMessage=(e:any)=>{if(receiving)return;try{check(signal,deadline);const result=collector.push(e.data);progress(collector.progress());if(result){receiving=true;void rt.persistDirect(media,result).then(()=>{check(signal,deadline);channel!.send('ferv-complete:'+media.digest);done=true;}).catch(e=>{failure=e;});}}catch(e){failure=e;}};
 const onChannel=(event:any)=>{if(channel){event.channel.close();return;}channel=event.channel as Channel;channel.addEventListener('message',onMessage);channel.addEventListener('error',()=>{failure=Error('Canal direto interrompido.');});};
 pc.addEventListener('datachannel',onChannel);
 try{
  const state=await rt.p2pRead(media),devices=await rt.peerDevices(peerUid,requestId),remote=devices.find(d=>d.deviceId===state.sourceDevice);
  if(state.requestId!==requestId||state.targetDevice!==rt.deviceId||!remote||!await rt.verified(peerUid,remote))throw Error('Identidade do remetente não verificada.');
  await pc.setRemoteDescription(peer.description({type:'offer',sdp:state.offer}));await pc.setLocalDescription(await pc.createAnswer());
  const answer=await gather(peer,signal,deadline);await rt.p2pAnswer(media,answer);
  await until(()=>done||!!failure,signal,deadline);
  if(failure)throw failure;
  progress(1);await wait(300);
 }finally{pc.removeEventListener('datachannel',onChannel);channel?.removeEventListener('message',onMessage);channel?.close();pc.close();}
}
