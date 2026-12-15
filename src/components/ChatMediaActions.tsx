import {useEffect,useRef,useState} from 'react';
import {removeTemporaryMedia} from '@/lib/tempMedia';
import {View,Text,AppState} from 'react-native';
import {useAudioRecorder,useAudioRecorderState,RecordingPresets,requestRecordingPermissionsAsync,setAudioModeAsync} from 'expo-audio';
import {GhostButton,PrimaryButton,Notice} from './ui';
import {pickMedia,readRecording,type PickedMedia} from '@/lib/mediaPicker';
import {friendlyError} from '@/lib/errors';
import {DIRECT_MAX,MEDIA_MAX} from '@/lib/mediaCrypto';
import { useTheme } from '@/theme';
export function ChatMediaActions({disabled,onSend,direct,onDirect,open:forced}:{disabled:boolean;onSend:(file:PickedMedia)=>Promise<void>;direct?:boolean;onDirect?:(file:PickedMedia)=>Promise<void>;open?:boolean}){
  const { C, T } = useTheme();
 const [own,setOpen]=useState(false),open=forced??own,[busy,setBusy]=useState(false),[error,setError]=useState(''),[directMode,setDirectMode]=useState(false),[recorded,setRecorded]=useState<PickedMedia|null>(null);
 const recorder=useAudioRecorder(RecordingPresets.HIGH_QUALITY),state=useAudioRecorderState(recorder);
 const stopping=useRef<Promise<void>|null>(null),mounted=useRef(true),discard=useRef(false);
 useEffect(()=>{mounted.current=true;const sub=AppState.addEventListener('change',s=>{if(s!=='active'){discard.current=true;setRecorded(null);if(recorder.isRecording)void stop(false);}});return()=>{mounted.current=false;discard.current=true;sub.remove();if(recorder.isRecording)void stop(false);};},[recorder]);
 useEffect(()=>{if(state.isRecording&&state.durationMillis>=15000)void stop(true);},[state.durationMillis,state.isRecording]);
 async function choose(k:'camera'|'gallery'|'file'){if(disabled||busy)return;setBusy(true);setError('');try{const f=await pickMedia(k,directMode&&direct?DIRECT_MAX:MEDIA_MAX);if(f)await (directMode&&direct&&onDirect?onDirect(f):onSend(f));}catch(e){setError(friendlyError(e));}finally{setBusy(false);}}
 async function start(){if(disabled||busy||recorder.isRecording||recorded)return;setBusy(true);setError('');try{const p=await requestRecordingPermissionsAsync();if(!p.granted)throw Error('Permissão de microfone não concedida.');await setAudioModeAsync({allowsRecording:true,playsInSilentMode:true});await recorder.prepareToRecordAsync();discard.current=false;recorder.record();}catch(e){setError(friendlyError(e));}finally{setBusy(false);}}
 function stop(send:boolean){
  if(!send)discard.current=true;if(stopping.current)return stopping.current;if(!recorder.isRecording)return Promise.resolve();
  if(mounted.current)setBusy(true);
  const task=(async()=>{try{await recorder.stop();await setAudioModeAsync({allowsRecording:false});const uri=recorder.uri;
   if(send&&!discard.current&&mounted.current&&uri){const data=await readRecording(uri);if(!discard.current&&mounted.current)setRecorded(data);else data.data.fill(0);}
   else {removeTemporaryMedia(uri);if(mounted.current)setRecorded(null);}
  }catch(e){try{removeTemporaryMedia(recorder.uri);}catch{}if(mounted.current)setError(friendlyError(e));}
  finally{stopping.current=null;if(mounted.current)setBusy(false);}})();
  stopping.current=task;return task;
 }
 return <View style={{gap:6,paddingHorizontal:10}}>
 {forced===undefined?<GhostButton title={open?'Fechar anexos':'＋ Anexos'} onPress={()=>{if(!state.isRecording)setOpen(v=>!v);}}/>:null}
 {open?<><Notice>Fotos são reduzidas automaticamente. Arquivos grandes vão melhor por conexão direta.</Notice>{direct?<GhostButton title={directMode?'Modo direto (P2P) ativado':'Usar transferência direta (P2P)'} onPress={()=>setDirectMode(v=>!v)}/>:null}{directMode&&direct?<Notice>O outro aparelho precisa aceitar com o chat aberto. Uma conexão direta pode revelar seu IP ao contato. Sem TURN, algumas redes não conectam. Nenhum arquivo é enviado pelo servidor neste modo.</Notice>:null}<View style={{flexDirection:'row',flexWrap:'wrap',gap:5}}>{(['camera','gallery','file'] as const).map(k=><GhostButton key={k} title={k==='camera'?'Câmera':k==='gallery'?'Galeria':'Arquivo'} onPress={()=>void choose(k)}/>)}</View>{recorded?<><Text style={T.small}>Áudio gravado · {Math.ceil(recorded.data.length/1024)} KB</Text><PrimaryButton title="Enviar gravação" loading={busy} disabled={disabled} onPress={()=>{setBusy(true);void (directMode&&direct&&onDirect?onDirect(recorded):onSend(recorded)).then(()=>setRecorded(null)).catch(e=>setError(friendlyError(e))).finally(()=>setBusy(false));}}/><GhostButton title="Descartar áudio" onPress={()=>setRecorded(null)}/></>:null}{state.isRecording?<><Text style={T.small}>Gravando · {Math.floor(state.durationMillis/1000)}s</Text><PrimaryButton title="Parar gravação" loading={busy} onPress={()=>void stop(true)}/><GhostButton title="Cancelar gravação" onPress={()=>void stop(false)}/></>:<GhostButton title="Gravar áudio" onPress={()=>void start()}/>}</>:null}
 {error?<Text style={[T.small,{color:C.danger}]}>{error}</Text>:null}
 </View>;
}
