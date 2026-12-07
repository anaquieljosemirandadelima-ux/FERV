import type {Peer,Description} from './p2pTypes';
export function newPeer():Peer{
 if(!window.isSecureContext||!window.RTCPeerConnection)throw Error('WebRTC indisponível.');
 const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
 return {connection:pc as unknown as Peer['connection'],description:(d:Description)=>new RTCSessionDescription(d)};
}
