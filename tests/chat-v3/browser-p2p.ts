import {sendDirect,receiveDirect} from './p2pTransfer';
import {sealMedia,openMedia,mediaDigest,type MediaPointer} from './mediaCrypto';
import {hex} from './chatCrypto';
import type {Peer,Description} from './p2pTypes';
const peerFactory=():Peer=>({connection:new RTCPeerConnection({iceServers:[]}) as unknown as Peer['connection'],description:(d:Description)=>new RTCSessionDescription(d)});
async function run(){
 const plain=new Uint8Array(50000).map((_,i)=>i%251),key=new Uint8Array(32).fill(17),nonce=new Uint8Array(24).fill(9);
 const data=sealMedia(plain,key,nonce,true);
 const m:MediaPointer={v:1,owner:'alice',mediaId:'a'.repeat(32),name:'teste.bin',mime:'application/octet-stream',bytes:plain.length,key:hex(key),digest:mediaDigest(data),albumId:null,transport:'p2p'};
 let offer:string|null=null,answer:string|null=null,received:Uint8Array|null=null;
 const state=()=>({offer:offer!,answer,expiresAt:Date.now()+180000,requestId:'alice:bob',sourceDevice:'a'.repeat(32),targetDevice:'b'.repeat(32)});
 const a={directData:async()=>data,p2pOffer:async(_r:string,_p:string,_m:MediaPointer,s:string)=>{offer=s;},p2pRead:async()=>state(),p2pClose:async()=>{}};
 const b={deviceId:'b'.repeat(32),p2pRead:async()=>state(),peerDevices:async()=>[{deviceId:'a'.repeat(32)}],verified:async()=>true,p2pAnswer:async(_m:MediaPointer,s:string)=>{answer=s;},persistDirect:async(_m:MediaPointer,d:Uint8Array)=>{received=openMedia(d,m);}};
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),30000);
 try{
  const send=sendDirect(a as any,'alice:bob','bob',m,c.signal,()=>{},peerFactory);
  while(!offer){if(c.signal.aborted)throw Error('Offer timeout');await new Promise(r=>setTimeout(r,50));}
  await Promise.all([send,receiveDirect(b as any,'alice:bob','alice',m,c.signal,()=>{},peerFactory)]);
  if(!received||!(received as Uint8Array).every((v,i)=>v===plain[i])||(received as Uint8Array).length!==plain.length)throw Error('Mismatch');
  return true;
 }finally{clearTimeout(timer);}
}
(globalThis as any).runFervP2P=run;
