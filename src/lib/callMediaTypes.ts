import type {CallMode} from './callProtocol';
export type Track={kind:string;enabled:boolean;stop:()=>void};
export type Stream={getTracks:()=>Track[];getAudioTracks:()=>Track[];getVideoTracks:()=>Track[]};
export type CallPeer={
 local:Stream;remote:Stream|null;connectionState:string;
 offer:()=>Promise<string>;answer:(offer:string)=>Promise<string>;applyAnswer:(answer:string)=>Promise<void>;
 setMic:(on:boolean)=>void;setCamera:(on:boolean)=>void;
 close:()=>void;
};
export type OpenCallMedia=(mode:CallMode,signal:AbortSignal,onRemote:(s:Stream)=>void,onState:(s:string)=>void)=>Promise<CallPeer>;
