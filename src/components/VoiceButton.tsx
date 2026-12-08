import {useEffect,useRef,useState} from 'react';
import {Animated,PanResponder,StyleSheet,Text,View} from 'react-native';
import {useAudioRecorder,useAudioRecorderState,RecordingPresets,requestRecordingPermissionsAsync,getRecordingPermissionsAsync,setAudioModeAsync} from 'expo-audio';
import {Icon} from './Icon';
import {readRecording,type PickedMedia} from '@/lib/mediaPicker';
import {removeTemporaryMedia} from '@/lib/tempMedia';
import {friendlyError} from '@/lib/errors';
import {C,F} from '@/theme';
const MAX_MS=15000,MIN_MS=700,CANCEL_DX=-90;
const clock=(ms:number)=>{const s=Math.floor(ms/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};

// Botão de microfone como no protótipo: segure para gravar, solte para enviar, deslize para a esquerda para cancelar.
// Gravações de até 15 segundos (limite atual do servidor de mídia).
export function VoiceButton({onSend,onError,disabled}:{onSend:(f:PickedMedia)=>Promise<void>;onError:(m:string)=>void;disabled?:boolean}){
 const recorder=useAudioRecorder(RecordingPresets.HIGH_QUALITY),state=useAudioRecorderState(recorder,200);
 const [active,setActive]=useState(false),[cancelling,setCancelling]=useState(false);
 const holding=useRef(false),cancel=useRef(false),starting=useRef<Promise<boolean>|null>(null),startedAt=useRef(0),stopping=useRef(false);
 const pulse=useRef(new Animated.Value(0)).current;
 // O PanResponder é criado uma vez: lê sempre as funções mais novas por esta ref.
 const cb=useRef({onSend,onError,disabled});cb.current={onSend,onError,disabled};
 useEffect(()=>{if(!active){pulse.setValue(0);return;}const a=Animated.loop(Animated.sequence([Animated.timing(pulse,{toValue:1,duration:700,useNativeDriver:true}),Animated.timing(pulse,{toValue:0,duration:700,useNativeDriver:true})]));a.start();return()=>a.stop();},[active,pulse]);
 useEffect(()=>()=>{if(recorder.isRecording){cancel.current=true;void finish();}},[]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(active&&state.durationMillis>=MAX_MS)void finish();},[state.durationMillis,active]);// eslint-disable-line react-hooks/exhaustive-deps
 async function begin(){
  const p=await getRecordingPermissionsAsync();
  if(!p.granted){const r=await requestRecordingPermissionsAsync();if(!r.granted)cb.current.onError('Permita o microfone para gravar áudio.');return false;}
  if(!holding.current)return false;
  await setAudioModeAsync({allowsRecording:true,playsInSilentMode:true});
  await recorder.prepareToRecordAsync();
  if(!holding.current){await setAudioModeAsync({allowsRecording:false});return false;}
  recorder.record();startedAt.current=Date.now();setActive(true);return true;
 }
 async function finish(){
  if(stopping.current)return;stopping.current=true;
  try{
   const ok=await (starting.current??Promise.resolve(false));if(!ok)return;
   const long=Date.now()-startedAt.current>=MIN_MS,send=!cancel.current&&long;
   await recorder.stop();await setAudioModeAsync({allowsRecording:false});
   const uri=recorder.uri;setActive(false);
   if(!send){removeTemporaryMedia(uri);if(!cancel.current&&!long)cb.current.onError('Segure o microfone para gravar.');return;}
   if(uri)await cb.current.onSend(await readRecording(uri));
  }catch(e){try{removeTemporaryMedia(recorder.uri);}catch{}cb.current.onError(friendlyError(e));}
  finally{setActive(false);setCancelling(false);starting.current=null;stopping.current=false;}
 }
 const pan=useRef(PanResponder.create({
  onStartShouldSetPanResponder:()=>!cb.current.disabled,onMoveShouldSetPanResponder:()=>false,onPanResponderTerminationRequest:()=>false,
  onPanResponderGrant:()=>{holding.current=true;cancel.current=false;setCancelling(false);starting.current=begin().catch(e=>{cb.current.onError(friendlyError(e));return false;});},
  onPanResponderMove:(_,g)=>{const c=g.dx<CANCEL_DX;if(c!==cancel.current){cancel.current=c;setCancelling(c);}},
  onPanResponderRelease:()=>{holding.current=false;void finish();},
  onPanResponderTerminate:()=>{holding.current=false;cancel.current=true;void finish();},
 })).current;
 const ring=pulse.interpolate({inputRange:[0,1],outputRange:[1,1.25]});
 return <>
  {active?<View style={st.bar} pointerEvents="none">
   <Animated.View style={[st.rec,{opacity:pulse.interpolate({inputRange:[0,1],outputRange:[1,.35]})}]}/>
   <Text style={st.time}>{clock(state.durationMillis)}</Text>
   <View style={st.hint}><Icon name="back" size={14} color={cancelling?C.danger:C.text2} stroke={2.4}/><Text style={[st.hintText,cancelling?{color:C.danger}:null]}>{cancelling?'Solte para cancelar':'Deslize para cancelar'}</Text></View>
  </View>:null}
  <View {...pan.panHandlers} accessible accessibilityRole="button" accessibilityLabel="Segure para gravar áudio" style={st.hit}>
   {active?<Animated.View style={[st.halo,{transform:[{scale:ring}]}]}/>:null}
   <View style={[st.btn,active?st.btnOn:null]}><Icon name="mic" size={22} stroke={2.2} color={active?'#FFFFFF':C.ink}/></View>
  </View>
 </>;
}
const st=StyleSheet.create({
 hit:{width:50,height:50,alignItems:'center',justifyContent:'center'},
 btn:{width:50,height:50,borderRadius:25,backgroundColor:C.yellow,alignItems:'center',justifyContent:'center'},
 btnOn:{backgroundColor:'#DC2626',transform:[{scale:1.18}]},
 halo:{position:'absolute',width:70,height:70,borderRadius:35,backgroundColor:'rgba(220,38,38,.18)'},
 bar:{position:'absolute',left:0,right:62,top:0,bottom:0,flexDirection:'row',alignItems:'center',gap:10,paddingLeft:16,backgroundColor:C.bg,zIndex:2},
 rec:{width:12,height:12,borderRadius:6,backgroundColor:'#DC2626'},
 time:{fontFamily:F.bold,fontSize:17,color:C.ink,minWidth:44},
 hint:{flex:1,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6},
 hintText:{fontFamily:F.regular,fontSize:15,color:C.text2},
});
