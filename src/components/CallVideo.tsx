import {RTCView} from 'react-native-webrtc';
import {View} from 'react-native';
import type {Stream} from '@/lib/callMediaTypes';
export function CallVideo({stream,local=false,small=false,video=true}:{stream:Stream|null;local?:boolean;small?:boolean;video?:boolean}){
 if(!stream||!video)return null;
 const native=stream as unknown as {toURL:()=>string};
 return <View style={{height:small?132:310,width:small?100:'100%',overflow:'hidden',borderRadius:16,backgroundColor:'#111827'}}><RTCView streamURL={native.toURL()} mirror={local} objectFit="cover" zOrder={small?1:0} style={{flex:1}}/></View>;
}
