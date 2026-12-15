import {useEffect,useRef,useState} from 'react';
import {AppState,Modal,View,Text,ScrollView} from 'react-native';
import {useCallInvite} from '@/context/CallInviteProvider';
import {openCallMedia} from '@/lib/callMedia';
import type {CallPeer,Stream} from '@/lib/callMediaTypes';
import type {CallState,CallMode} from '@/lib/callProtocol';
import type {ChatV3Runtime} from '@/lib/chatV3Runtime';
import type {RemoteDevice} from '@/lib/chatV3Transport';
import {Screen,PrimaryButton,GhostButton,Notice,PressScale} from './ui';
import {CallVideo} from './CallVideo';
import {Icon} from './Icon';
import {useReducedMotion} from '@/lib/useReducedMotion';
import {friendlyError} from '@/lib/errors';
import { useTheme, makeStyles } from '@/theme';
type Session={control:AbortController;id?:string;media?:CallPeer;remote:RemoteDevice;incoming:boolean;mode:CallMode;polling:boolean;answerApplied:boolean;accepted:boolean;startedAt?:number;lastPoll?:number};
type Props={runtime:ChatV3Runtime;requestId:string;peer:string;name:string;ready:boolean;remotes:{device:RemoteDevice;verified:boolean}[];disabled:boolean;request?:{mode:CallMode;n:number}|null;hideButtons?:boolean};
export function ChatCallPanel({runtime,requestId,peer,name,ready,remotes,disabled,request,hideButtons}:Props){
  const { C, T } = useTheme(); const st = useSt();
 const reduced=useReducedMotion(),invite=useCallInvite(),incoming=invite?.requestId===requestId&&invite.deviceId===runtime.deviceId&&invite.other===peer?invite:null;
 const [confirm,setConfirm]=useState<CallMode|null>(null),[selected,setSelected]=useState<string|null>(null),[shown,setShown]=useState(false),[phase,setPhase]=useState(''),[error,setError]=useState(''),[mode,setMode]=useState<CallMode>('audio'),[local,setLocal]=useState<Stream|null>(null),[remote,setRemote]=useState<Stream|null>(null),[mic,setMic]=useState(true),[camera,setCamera]=useState(true),[seconds,setSeconds]=useState(0);
 const session=useRef<Session|null>(null),mounted=useRef(true);
 function stop(reason:string,notify=true){
  const s=session.current;session.current=null;s?.control.abort();s?.media?.close();
  if(s?.id&&notify)void runtime.endCall(s.id).catch(()=>{});
  if(mounted.current){setLocal(null);setRemote(null);setPhase(reason);setConfirm(null);}
 }
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;stop('',true);};},[runtime,requestId]);
 useEffect(()=>{if(!ready&&session.current)stop('Acesso à conversa indisponível.');},[ready]);
 useEffect(()=>{const sub=AppState.addEventListener('change',s=>{if(s==='background'&&session.current)stop('Chamada encerrada ao sair do aplicativo.');});return()=>sub.remove();},[runtime]);
 function valid(s:Session){return mounted.current&&session.current===s&&!s.control.signal.aborted;}
 function state(s:Session,value:string){if(!valid(s))return;if(value==='connected'){setPhase('Em chamada');}else if(value==='failed'||value==='closed'){stop('Não foi possível manter a conexão direta.');}else if(value==='disconnected')setPhase('Reconectando…');}
 async function checkState(s:Session,c:CallState){
  if(!valid(s))return;
  if(!['ringing','accepted'].includes(c.state)){stop(c.state==='declined'?'Chamada recusada':c.state==='missed'?'Sem resposta':'Chamada encerrada',false);return;}
  await runtime.checkCallPeer(c,peer,requestId,s.remote);
  if(c.state==='accepted'){
   if(!s.accepted){s.accepted=true;s.startedAt=c.acceptedAt??Date.now();setPhase('Conectando…');}
   if(!s.incoming&&!s.answerApplied&&c.answer&&s.media){await s.media.applyAnswer(c.answer);s.answerApplied=true;}
   if(s.media?.connectionState==='connected')setPhase('Em chamada');
  }
 }
 async function poll(s:Session){if(!valid(s)||!s.id||s.polling||(s.accepted&&s.lastPoll&&Date.now()-s.lastPoll<20000))return;s.polling=true;s.lastPoll=Date.now();try{const c=await runtime.pollCall(s.id);await checkState(s,c);}catch(e){if(valid(s))stop(friendlyError(e));}finally{s.polling=false;}}
 useEffect(()=>{if(!shown)return;const timer=setInterval(()=>{const s=session.current;if(s){void poll(s);if(s.startedAt)setSeconds(Math.max(0,Math.floor((Date.now()-s.startedAt)/1000)));}},5000);return()=>clearInterval(timer);},[shown,runtime,requestId]);
 async function start(callMode:CallMode,device:RemoteDevice,callId?:string){
  if(session.current||disabled||!ready)return;
  const s:Session={control:new AbortController(),remote:device,incoming:!!callId,mode:callMode,polling:false,answerApplied:false,accepted:false,id:callId};
  session.current=s;setMode(callMode);setMic(true);setCamera(callMode==='video');setSeconds(0);setError('');setConfirm(null);setShown(true);setPhase('Preparando chamada…');
  try{
   let c:CallState|undefined;
   if(callId){c=await runtime.pollCall(callId);if(c.state!=='ringing'||!c.offer||c.mode!==callMode)throw Error('A chamada não está mais disponível.');await runtime.checkCallPeer(c,peer,requestId,device);}
   const media=await openCallMedia(callMode,s.control.signal,stream=>{if(valid(s))setRemote(stream);},v=>state(s,v));s.media=media;if(!valid(s)){media.close();return;}setLocal(media.local);
   if(c&&c.offer){const answer=await media.answer(c.offer);if(!valid(s))return;const result=await runtime.acceptCall(c,peer,requestId,device,answer);if(!valid(s)){void runtime.endCall(result.callId).catch(()=>{});return;}await checkState(s,result);}
   else{const offer=await media.offer();if(!valid(s))return;const result=await runtime.startCall(requestId,peer,device,callMode,offer);s.id=result.callId;if(!valid(s)){void runtime.endCall(result.callId).catch(()=>{});return;}setPhase('Chamando…');await checkState(s,result);}
  }catch(e){if(valid(s))stop(friendlyError(e));}
 }
 const trusted=remotes.filter(d=>d.verified);
 // Botões de chamada no cabeçalho da conversa (vídeo) e no menu (áudio).
 useEffect(()=>{if(!request||!ready||session.current)return;setSelected(trusted[0]?.device.deviceId??null);setConfirm(request.mode);},[request?.n]);
 async function accept(){if(!incoming)return;try{const c=await runtime.pollCall(incoming.callId),d=trusted.find(x=>x.device.deviceId===c.callerDevice);if(!d)throw Error('Verifique o aparelho do contato antes de atender.');await start(incoming.mode,d.device,incoming.callId);}catch(e){setError(friendlyError(e));}}
 return <View style={{gap:6,paddingHorizontal:12}}>
 {ready&&!shown&&!hideButtons?<View style={st.row}><PressScale label="Ligar por áudio" disabled={disabled||!trusted.length} onPress={()=>{setSelected(trusted[0]?.device.deviceId??null);setConfirm('audio');}} style={st.action}><Icon name="phone" size={21}/><Text style={T.label}>Áudio</Text></PressScale><PressScale label="Ligar por vídeo" disabled={disabled||!trusted.length} onPress={()=>{setSelected(trusted[0]?.device.deviceId??null);setConfirm('video');}} style={st.action}><Icon name="video" size={21}/><Text style={T.label}>Vídeo</Text></PressScale></View>:null}
 {incoming&&!shown?<View style={{gap:7}}><Notice>{incoming.mode==='video'?'Chamada de vídeo':'Chamada de áudio'} recebida. Atenda somente se reconhecer o contato. A conexão direta pode revelar seu IP ao outro aparelho.</Notice><PrimaryButton title="Atender" disabled={!ready||disabled} onPress={()=>void accept()}/><GhostButton title="Recusar" onPress={()=>void runtime.endCall(incoming.callId,true).catch(e=>setError(friendlyError(e)))}/></View>:null}
 {confirm&&!shown?<View style={{gap:6}}><Notice>O microfone{confirm==='video'?' e a câmera':''} serão ativados. A conexão direta pode revelar seu IP ao contato e depende da rede.</Notice>{trusted.length>1?trusted.map(d=><GhostButton key={d.device.deviceId} title={(selected===d.device.deviceId?'Selecionado: ':'Aparelho: ')+d.device.deviceId.slice(0,10)} onPress={()=>setSelected(d.device.deviceId)}/>):null}<PrimaryButton title="Confirmar chamada" disabled={disabled} onPress={()=>{const d=trusted.find(x=>x.device.deviceId===selected);if(d)void start(confirm,d.device);}}/><GhostButton title="Cancelar" onPress={()=>setConfirm(null)}/></View>:null}
 {error?<Text style={[T.small,{color:C.danger}]}>{error}</Text>:null}
 <Modal visible={shown} animationType={reduced?"none":"slide"} onRequestClose={()=>{stop('Chamada encerrada');setShown(false);}}><Screen edges={['top','bottom']}><ScrollView contentContainerStyle={st.modal}><Text style={[T.small,{textAlign:'center'}]}>FERV · {mode==='video'?'Vídeo':'Áudio'}</Text><Text style={[T.title,{textAlign:'center'}]}>{name}</Text><Text accessibilityLiveRegion="polite" style={[T.body,{textAlign:'center'}]}>{phase}</Text>{phase==='Em chamada'?<Text style={[T.small,{textAlign:'center'}]}>{Math.floor(seconds/60).toString().padStart(2,'0')}:{(seconds%60).toString().padStart(2,'0')}</Text>:null}
 {mode==='video'?<View style={{gap:8}}><CallVideo stream={remote}/><CallVideo stream={local} local small video={camera}/></View>:<><View style={st.avatar}><Icon name="phone" size={48} color={C.ink}/></View><CallVideo stream={remote} video={false}/></>}
 {session.current?.media?<><GhostButton title={mic?'Silenciar microfone':'Ativar microfone'} onPress={()=>{session.current?.media?.setMic(!mic);setMic(!mic);}}/>{mode==='video'?<GhostButton title={camera?'Desativar câmera':'Ativar câmera'} onPress={()=>{session.current?.media?.setCamera(!camera);setCamera(!camera);}}/>:null}</>:null}
 <GhostButton danger title={session.current?'Encerrar chamada':'Fechar'} onPress={()=>{stop('Chamada encerrada');setShown(false);}}/><Text style={[T.small,{textAlign:'center'}]}>Conexão direta WebRTC. Sem gravação pelo FERV.</Text></ScrollView></Screen></Modal>
 </View>;
}
const useSt=makeStyles(({ C }) => ({row:{flexDirection:'row',gap:8,justifyContent:'flex-end'},action:{minHeight:44,paddingHorizontal:14,borderRadius:22,backgroundColor:C.field,flexDirection:'row',alignItems:'center',gap:8},modal:{padding:22,gap:14,paddingBottom:32},avatar:{alignSelf:'center',height:112,width:112,borderRadius:56,backgroundColor:C.yellowSoft,alignItems:'center',justifyContent:'center',margin:24}}));
