import {useEffect,useState} from 'react';
import {Modal,View,Text,AppState,Platform,ScrollView} from 'react-native';
import {Image} from 'expo-image';
import {useAudioPlayer,useAudioPlayerStatus} from 'expo-audio';
import {useVideoPlayer,VideoView} from 'expo-video';
import {makeTempMedia,removeTemporaryMedia} from '@/lib/tempMedia';
import {GhostButton,PrimaryButton,Notice,Screen} from './ui';
import {exportMedia} from '@/lib/mediaPicker';
import { useTheme } from '@/theme';
// once: foto de visualização única (sem salvar/exportar; os bytes são zerados ao fechar).
export type PreviewData={data:Uint8Array;name:string;mime:string;once?:boolean};
function Audio({uri}:{uri:string}){
  const { T } = useTheme();const player=useAudioPlayer(uri),state=useAudioPlayerStatus(player);return <View style={{gap:12}}><Text style={T.body}>Áudio · {Math.floor(state.currentTime)} / {Math.floor(state.duration)} s</Text><PrimaryButton title={state.playing?'Pausar':'Reproduzir'} onPress={()=>state.playing?player.pause():player.play()}/><GhostButton title="Voltar ao início" onPress={()=>void player.seekTo(0)}/></View>;}
function Video({uri}:{uri:string}){const player=useVideoPlayer(uri);return <VideoView player={player} style={{width:'100%',height:300,backgroundColor:'#000'}} nativeControls contentFit="contain"/>;}
export function MediaPreview({value,onClose}:{value:PreviewData|null;onClose:()=>void}){
  const { C, T } = useTheme();
 const [uri,setUri]=useState<string|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  setUri(null);setError('');if(!value)return;
  let cleanup=()=>{};
  try{
   if(Platform.OS==='web'){
    const url=URL.createObjectURL(new Blob([new Uint8Array(value.data)],{type:value.mime}));setUri(url);cleanup=()=>URL.revokeObjectURL(url);
   }else{
    const file=makeTempMedia(value.name);cleanup=()=>removeTemporaryMedia(file.uri);file.create();file.write(value.data);setUri(file.uri);
   }
  }catch{try{cleanup();}catch{}setError('Não foi possível abrir o arquivo.');}
  const sub=AppState.addEventListener('change',s=>{if(s!=='active')onClose();});
  return()=>{sub.remove();try{cleanup();}catch{}if(value.once)value.data.fill(0);};
 },[value]);
 return <Modal visible={!!value} onRequestClose={onClose} animationType="slide"><Screen edges={['top','bottom']}><ScrollView contentContainerStyle={{padding:20,gap:14}}>
 <GhostButton title="Fechar" onPress={onClose}/><Text style={T.title}>{value?.once?'Foto · visualização única':value?.name}</Text>
 {error?<Text style={[T.small,{color:C.danger}]}>{error}</Text>:null}
 {value&&uri?(value.mime.startsWith('image/')?<Image source={{uri}} contentFit="contain" cachePolicy="none" style={{width:'100%',height:360}}/>:value.mime.startsWith('video/')?<Video uri={uri}/>:value.mime.startsWith('audio/')?<Audio uri={uri}/>:<Notice>Use Salvar ou abrir para visualizar este tipo de arquivo.</Notice>):null}
 {value?.once?<Text style={T.small}>Esta foto só pode ser vista agora. Ao fechar, ela é apagada deste aparelho. Print bloqueado.</Text>:null}
 {value&&!value.once?<PrimaryButton title="Salvar ou abrir em outro aplicativo" onPress={()=>void exportMedia(value.data,value.name,value.mime).catch(e=>setError(String(e)))}/>:null}
 {value?.once?null:<Text style={T.small}>Arquivos exportados ficam fora do controle do FERV.</Text>}
 </ScrollView></Screen></Modal>;
}
