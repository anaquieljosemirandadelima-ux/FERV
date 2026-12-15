import {useEffect,useRef,useState} from 'react';
import {Animated,PanResponder,Pressable,Text,View,Linking} from 'react-native';
import {useAudioRecorder,useAudioRecorderState,RecordingPresets,requestRecordingPermissionsAsync,getRecordingPermissionsAsync,setAudioModeAsync} from 'expo-audio';
import {Icon} from './Icon';
import {readRecording,type PickedMedia} from '@/lib/mediaPicker';
import {removeTemporaryMedia} from '@/lib/tempMedia';
import {friendlyError} from '@/lib/errors';
import { F, useTheme, makeStyles } from '@/theme';
// Voz em AAC mono 32 kbps (~4 KB/s): 8 minutos cabem no limite do servidor.
const VOICE={...RecordingPresets.HIGH_QUALITY,sampleRate:22050,numberOfChannels:1,bitRate:32000};
const MAX_MS=480000,MIN_MS=700,CANCEL_DX=-90,LOCK_DY=-70;
const RED='#DC2626';
const clock=(ms:number)=>{const s=Math.floor(ms/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
type Mode='idle'|'hold'|'locked';

// Microfone como no protótipo: segure para gravar, solte para enviar, deslize para a esquerda para cancelar,
// deslize para cima para travar (aí aparecem apagar, pausar e enviar). Gravações de até 8 minutos.
export function VoiceButton({onSend,onError,disabled}:{onSend:(f:PickedMedia)=>Promise<void>;onError:(m:string)=>void;disabled?:boolean}){
  const { C } = useTheme(); const st = useSt();
 const recorder=useAudioRecorder(VOICE),state=useAudioRecorderState(recorder,200);
 const [mode,setModeState]=useState<Mode>('idle'),[cancelling,setCancelling]=useState(false),[paused,setPaused]=useState(false);
 const modeRef=useRef<Mode>('idle'),holding=useRef(false),cancel=useRef(false),starting=useRef<Promise<boolean>|null>(null),startedAt=useRef(0),stopping=useRef(false),duration=useRef(0);
 const pulse=useRef(new Animated.Value(0)).current,enter=useRef(new Animated.Value(0)).current,lift=useRef(new Animated.Value(0)).current;
 // O PanResponder é criado uma vez: lê sempre as funções mais novas por esta ref.
 const cb=useRef({onSend,onError,disabled});cb.current={onSend,onError,disabled};
 duration.current=state.durationMillis;
 const setMode=(m:Mode)=>{modeRef.current=m;setModeState(m);};
 const active=mode!=='idle';
 useEffect(()=>{
  if(!active){pulse.setValue(0);enter.setValue(0);lift.setValue(0);return;}
  Animated.spring(enter,{toValue:1,useNativeDriver:true,speed:22,bounciness:6}).start();
  const a=Animated.loop(Animated.sequence([Animated.timing(pulse,{toValue:1,duration:700,useNativeDriver:true}),Animated.timing(pulse,{toValue:0,duration:700,useNativeDriver:true})]));a.start();return()=>a.stop();
 },[active,pulse,enter,lift]);
 useEffect(()=>()=>{if(recorder.isRecording||modeRef.current!=='idle'){cancel.current=true;void finish();}},[]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(active&&state.durationMillis>=MAX_MS)void finish();},[state.durationMillis,active]);// eslint-disable-line react-hooks/exhaustive-deps
 async function begin(){
  const p=await getRecordingPermissionsAsync();
  if(!p.granted){
   // Recusa definitiva: o Android não pergunta mais; leva para as configurações do app.
   if(!p.canAskAgain){cb.current.onError('O microfone está bloqueado para o FERV. Libere em Configurações > Permissões > Microfone.');void Linking.openSettings().catch(()=>{});return false;}
   const r=await requestRecordingPermissionsAsync();
   if(!r.granted)cb.current.onError(r.canAskAgain?'Permita o microfone para gravar áudio.':'O microfone está bloqueado para o FERV. Libere em Configurações > Permissões > Microfone.');
   return false;
  }
  if(!holding.current)return false;
  await setAudioModeAsync({allowsRecording:true,playsInSilentMode:true});
  await recorder.prepareToRecordAsync();
  if(!holding.current){await setAudioModeAsync({allowsRecording:false});return false;}
  recorder.record();startedAt.current=Date.now();setPaused(false);setMode('hold');return true;
 }
 async function finish(){
  if(stopping.current)return;stopping.current=true;
  try{
   const ok=await (starting.current??Promise.resolve(false));if(!ok)return;
   const long=Math.max(duration.current,0)>=MIN_MS||Date.now()-startedAt.current>=MIN_MS,send=!cancel.current&&long;
   await recorder.stop();await setAudioModeAsync({allowsRecording:false});
   const uri=recorder.uri;setMode('idle');
   if(!send){removeTemporaryMedia(uri);if(!cancel.current&&!long)cb.current.onError('Segure o microfone para gravar.');return;}
   if(uri)await cb.current.onSend(await readRecording(uri));
  }catch(e){try{removeTemporaryMedia(recorder.uri);}catch{}cb.current.onError(friendlyError(e));}
  finally{setMode('idle');setCancelling(false);setPaused(false);starting.current=null;stopping.current=false;}
 }
 function togglePause(){if(modeRef.current!=='locked')return;if(paused){recorder.record();setPaused(false);}else{recorder.pause();setPaused(true);}}
 const pan=useRef(PanResponder.create({
  onStartShouldSetPanResponder:()=>!cb.current.disabled&&modeRef.current==='idle',onMoveShouldSetPanResponder:()=>false,onPanResponderTerminationRequest:()=>false,
  onPanResponderGrant:()=>{holding.current=true;cancel.current=false;setCancelling(false);lift.setValue(0);starting.current=begin().catch(e=>{cb.current.onError(friendlyError(e));return false;});},
  onPanResponderMove:(_,g)=>{
   if(modeRef.current==='locked')return;
   if(g.dy<LOCK_DY&&modeRef.current==='hold'){setMode('locked');cancel.current=false;setCancelling(false);return;}
   lift.setValue(Math.max(0,Math.min(1,g.dy/LOCK_DY)));
   const c=g.dx<CANCEL_DX;if(c!==cancel.current){cancel.current=c;setCancelling(c);}
  },
  onPanResponderRelease:()=>{holding.current=false;if(modeRef.current==='locked')return;void finish();},
  onPanResponderTerminate:()=>{holding.current=false;if(modeRef.current==='locked')return;cancel.current=true;void finish();},
 })).current;
 const ring=pulse.interpolate({inputRange:[0,1],outputRange:[1,1.25]});
 const rise=Animated.add(enter.interpolate({inputRange:[0,1],outputRange:[24,0]}),lift.interpolate({inputRange:[0,1],outputRange:[0,-24]}));
 const blink={opacity:pulse.interpolate({inputRange:[0,1],outputRange:[1,.35]})};
 if(mode==='locked')return <Animated.View style={[st.locked,{opacity:enter}]}>
  <Pressable onPress={()=>{cancel.current=true;void finish();}} accessibilityRole="button" accessibilityLabel="Apagar gravação" style={st.trash}><Icon name="trash" size={24} color={RED} stroke={2.2}/></Pressable>
  <View style={st.pill}><Animated.View style={[st.rec,paused?null:blink]}/><Text style={st.time}>{clock(state.durationMillis)}</Text></View>
  <Pressable onPress={togglePause} accessibilityRole="button" accessibilityLabel={paused?'Continuar gravação':'Pausar gravação'} style={st.pause}>{paused?<Icon name="mic" size={20} color={RED} stroke={2.2}/>:<View style={{flexDirection:'row',gap:4}}><View style={st.bar1}/><View style={st.bar1}/></View>}</Pressable>
  <Pressable onPress={()=>{cancel.current=false;void finish();}} accessibilityRole="button" accessibilityLabel="Enviar áudio" style={st.btn}><Icon name="send" size={22} stroke={2.2} color={C.onYellow}/></Pressable>
 </Animated.View>;
 return <>
  {active?<View style={st.bar} pointerEvents="none">
   <Animated.View style={[st.rec,blink]}/>
   <Text style={st.time}>{clock(state.durationMillis)}</Text>
   <View style={st.hint}><Icon name="back" size={14} color={cancelling?C.danger:C.text2} stroke={2.4}/><Text style={[st.hintText,cancelling?{color:C.danger}:null]}>{cancelling?'Solte para cancelar':'Deslize para cancelar'}</Text></View>
  </View>:null}
  {active?<Animated.View pointerEvents="none" style={[st.lockHint,{opacity:enter,transform:[{translateY:rise}]}]}>
   <Icon name="lock" size={18} stroke={2.2}/><View style={{transform:[{rotate:'180deg'}]}}><Icon name="chevd" size={14} stroke={2.4} color={C.text2}/></View>
  </Animated.View>:null}
  <View {...pan.panHandlers} accessible accessibilityRole="button" accessibilityLabel="Segure para gravar áudio" style={st.hit}>
   {active?<Animated.View style={[st.halo,{transform:[{scale:ring}]}]}/>:null}
   <View style={[st.btn,active?st.btnOn:null]}><Icon name="mic" size={22} stroke={2.2} color={active?'#FFFFFF':C.onYellow}/></View>
  </View>
 </>;
}
const useSt=makeStyles(({ C }) => ({
 hit:{width:50,height:50,alignItems:'center',justifyContent:'center'},
 btn:{width:50,height:50,borderRadius:25,backgroundColor:C.yellow,alignItems:'center',justifyContent:'center'},
 btnOn:{backgroundColor:RED,transform:[{scale:1.18}]},
 halo:{position:'absolute',width:70,height:70,borderRadius:35,backgroundColor:'rgba(220,38,38,.18)'},
 bar:{position:'absolute',left:0,right:62,top:0,bottom:0,flexDirection:'row',alignItems:'center',gap:10,paddingLeft:16,backgroundColor:C.bg,zIndex:2},
 lockHint:{position:'absolute',right:10,bottom:66,width:50,height:66,borderRadius:25,backgroundColor:C.bg,alignItems:'center',justifyContent:'center',gap:4,borderWidth:1,borderColor:C.line,shadowColor: C.shadow,shadowOpacity:.12,shadowRadius:10,shadowOffset:{width:0,height:4},elevation:5,zIndex:3},
 rec:{width:12,height:12,borderRadius:6,backgroundColor:RED},
 time:{fontFamily:F.bold,fontSize:17,color:C.ink,minWidth:44},
 hint:{flex:1,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6},
 hintText:{fontFamily:F.regular,fontSize:15,color:C.text2},
 locked:{position:'absolute',left:0,right:0,top:0,bottom:0,flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:10,backgroundColor:C.bg,zIndex:4},
 trash:{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center'},
 pill:{flex:1,height:48,borderRadius:24,backgroundColor:C.field,flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:16},
 pause:{width:48,height:48,borderRadius:24,borderWidth:2,borderColor:RED,alignItems:'center',justifyContent:'center'},
 bar1:{width:4,height:14,borderRadius:2,backgroundColor:RED},
}));
