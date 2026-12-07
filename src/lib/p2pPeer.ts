import {RTCPeerConnection,RTCSessionDescription} from 'react-native-webrtc';
import type {Peer,Description} from './p2pTypes';
// Data channels only; no camera/microphone or media tracks in this phase.
export function newPeer():Peer{
 const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
 // Native and browser adapters expose the same subset used by the transfer.
 return {connection:pc as unknown as Peer['connection'],description:(d:Description)=>new RTCSessionDescription(d)};
}
