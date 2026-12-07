import {createElement,useEffect,useRef,useState} from 'react';
import {View} from 'react-native';
import {GhostButton} from './ui';
import type {Stream} from '@/lib/callMediaTypes';
export function CallVideo({stream,local=false,small=false,video=true}:{stream:Stream|null;local?:boolean;small?:boolean;video?:boolean}){
 const ref=useRef<HTMLVideoElement|null>(null),[blocked,setBlocked]=useState(false);
 useEffect(()=>{const el=ref.current;if(!el)return;el.srcObject=stream as unknown as MediaStream;setBlocked(false);if(stream)void el.play().catch(()=>setBlocked(true));return()=>{el.srcObject=null;};},[stream]);
 return <View style={{height:video?(small?132:310):1,width:small?100:'100%',overflow:video?'hidden':'visible',borderRadius:16,backgroundColor:video?'#111827':'transparent'}}>
 {createElement('video',{ref,autoPlay:true,playsInline:true,muted:local,style:{width:'100%',height:video?'100%':1,objectFit:'cover',transform:local?'scaleX(-1)':undefined,opacity:video?1:0}})}
 {blocked?<GhostButton title="Ativar som / vídeo" onPress={()=>void ref.current?.play().then(()=>setBlocked(false)).catch(()=>{})}/>:null}</View>;
}
