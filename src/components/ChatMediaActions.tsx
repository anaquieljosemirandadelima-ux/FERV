import {useEffect,useState} from 'react';
import {View,Text,AppState} from 'react-native';
import {useAudioRecorder,useAudioRecorderState,RecordingPresets,requestRecordingPermissionsAsync,setAudioModeAsync} from 'expo-audio';
import {GhostButton,PrimaryButton,Notice} from './ui';
import {pickMedia,readRecording,type PickedMedia} from '@/lib/mediaPicker';
import {friendlyError} from '@/lib/errors';
import {DIRECT_MAX,MEDIA_MAX} from '@/lib/mediaCrypto';
import {T,C} from '@/theme';
export function ChatMediaActions({disabled,onSend,direct,onDirect}:{disabled:boolean;onSend:(file:PickedMedia)=>Promise<void>;direct?:boolean;onDirect?:(file:PickedMedia)=>Promise<void>}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[directMode,setDirectMode]=useState(false),[recorded,setRecorded]=useState<PickedMedia|null>(null);
 const recorder=useAudioRecorder(RecordingPresets.HIGH_QUALITY),state=useAudioRecorderState(recorder);
 useEffect(()=>{const sub=AppState.addEventListener('change',s=>{if(s!=='active'&&recorder.isRecording)void recorder.stop().catch(()=>{});});return()=>{sub.remove();if(recorder.isRecording)void recorder.stop().catch(()=>{});};},[recorder]);
 useEffect(()=>{if(state.isRecording&&state.durationMillis>=15000)void stop(true);},[state.durationMillis,state.isRecording]);
 async function choose(k:'camera'|'gallery'|'file'){if(disabled||busy)return;setBusy(true);setError('');try{const f=await pickMedia(k,directMode&&direct?DIRECT_MAX:MEDIA_MAX);if(f)await (directMode&&direct&&onDirect?onDirect(f):onSend(f));}catch(e){setError(friendlyError(e));}finally{setBusy(false);}}
 async function start(){if(disabled||busy||recorder.isRecording||recorded)return;setBusy(true);setError('');try{const p=await requestRecordingPermissionsAsync();if(!p.granted)throw Error('Permissão de microfone não concedida.');await setAudioModeAsync({allowsRecording:true,playsInSilentMode:true});await recorder.prepareToRecordAsync();recorder.record();}catch(e){setError(friendlyError(e));}finally{setBusy(false);}}
 async function stop(send:boolean){if(!recorder.isRecording)return;setBusy(true);try{await recorder.stop();await setAudioModeAsync({allowsRecording:false});if(send&&recorder.uri)setRecorded(await readRecording(recorder.uri));else if(!send)setRecorded(null);}catch(e){setError(friendlyError(e));}finally{setBusy(false);}}
 return <View style={{gap:6,paddingHorizontal:10}}>
 <GhostButton title={open?'Fechar anexos':'＋ Anexos'} onPress={()=>{if(!state.isRecording)setOpen(v=>!v);}}/>
 {open?<><Notice>Até 2 MB pelo servidor ou 20 MB em conexão direta. Gravações de até 15 segundos.</Notice>{direct?<GhostButton title={directMode?'Modo direto (P2P) ativado':'Usar transferência direta (P2P)'} onPress={()=>setDirectMode(v=>!v)}/>:null}{directMode&&direct?<Notice>O outro aparelho precisa aceitar com o chat aberto. Uma conexão direta pode revelar seu IP ao contato. Sem TURN, algumas redes não conectam. Nenhum arquivo é enviado pelo servidor neste modo.</Notice>:null}<View style={{flexDirection:'row',flexWrap:'wrap',gap:5}}>{(['camera','gallery','file'] as const).map(k=><GhostButton key={k} title={k==='camera'?'Câmera':k==='gallery'?'Galeria':'Arquivo'} onPress={()=>void choose(k)}/>)}</View>{recorded?<><Text style={T.small}>Áudio gravado · {Math.ceil(recorded.data.length/1024)} KB</Text><PrimaryButton title="Enviar gravação" loading={busy} disabled={disabled} onPress={()=>{setBusy(true);void (directMode&&direct&&onDirect?onDirect(recorded):onSend(recorded)).then(()=>setRecorded(null)).catch(e=>setError(friendlyError(e))).finally(()=>setBusy(false));}}/><GhostButton title="Descartar áudio" onPress={()=>setRecorded(null)}/></>:null}{state.isRecording?<><Text style={T.small}>Gravando · {Math.floor(state.durationMillis/1000)}s</Text><PrimaryButton title="Parar gravação" loading={busy} onPress={()=>void stop(true)}/><GhostButton title="Cancelar gravação" onPress={()=>void stop(false)}/></>:<GhostButton title="Gravar áudio" onPress={()=>void start()}/>}</>:null}
 {error?<Text style={[T.small,{color:C.danger}]}>{error}</Text>:null}
 </View>;
}
