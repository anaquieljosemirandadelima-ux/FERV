import * as Picker from 'expo-image-picker';
import * as Documents from 'expo-document-picker';
import {File} from 'expo-file-system';
import {makeTempMedia,removeTemporaryMedia} from './tempMedia';
import * as Sharing from 'expo-sharing';
import {ImageManipulator,SaveFormat} from 'expo-image-manipulator';
import {Platform} from 'react-native';
import {MEDIA_MAX,mediaMime,cleanName} from './mediaCrypto';
export type PickedMedia={name:string;mime:string;data:Uint8Array};
async function read(uri:string,name:string,mime:string,size?:number,webFile?:Blob,maxBytes=MEDIA_MAX):Promise<PickedMedia>{
 if(size!==undefined&&size>maxBytes)throw new Error('Selecione um arquivo de até '+Math.round(maxBytes/1048576)+' MB.');
 let bytes:Uint8Array;
 if(Platform.OS==='web'){
  if(webFile)bytes=new Uint8Array(await webFile.arrayBuffer());
  else {const r=await fetch(uri);if(!r.ok)throw new Error('Não foi possível abrir o arquivo.');bytes=new Uint8Array(await r.arrayBuffer());}
 }else{
  const file=new File(uri);if(file.size>maxBytes)throw new Error('Selecione um arquivo de até '+Math.round(maxBytes/1048576)+' MB.');bytes=await file.bytes();
 }
 if(!bytes.length||bytes.length>maxBytes)throw new Error('Arquivo vazio ou maior que '+Math.round(maxBytes/1048576)+' MB.');
 return {name:cleanName(name),mime:mediaMime(mime),data:bytes};
}
async function readTemporary(uri:string,name:string,mime:string,size?:number,webFile?:Blob,maxBytes=MEDIA_MAX){
 try{return await read(uri,name,mime,size,webFile,maxBytes);}
 finally{removeTemporaryMedia(uri);}
}
// Cópia temporária gerada pelo app (ex.: foto reduzida): lê e apaga.
export const readTemporaryFile=(uri:string,name:string,mime:string)=>readTemporary(uri,name,mime);
export const readRecording=(uri:string)=>readTemporary(uri,Platform.OS==='web'?'mensagem-de-voz.webm':'mensagem-de-voz.m4a',Platform.OS==='web'?'audio/webm':'audio/mp4');
export async function pickMedia(kind:'camera'|'gallery'|'file',maxBytes=MEDIA_MAX):Promise<PickedMedia|null>{
 if(kind==='file'){
  const result=await Documents.getDocumentAsync({type:'*/*',multiple:false,copyToCacheDirectory:true});
  if(result.canceled)return null;const a=result.assets[0];return readTemporary(a.uri,a.name,a.mimeType??'application/octet-stream',a.size,a.file,maxBytes);
 }
 if(kind==='camera'){
  const permission=await Picker.requestCameraPermissionsAsync();if(!permission.granted)throw new Error('Permissão de câmera não concedida.');
 }
 const options:Picker.ImagePickerOptions={mediaTypes:kind==='camera'?['images']:['images','videos'],quality:0.8,allowsEditing:false,videoMaxDuration:30,videoQuality:Picker.UIImagePickerControllerQualityType.Low};
 const result=kind==='camera'?await Picker.launchCameraAsync(options):await Picker.launchImageLibraryAsync(options);
 if(result.canceled)return null;const a=result.assets[0];
 // Foto: reduz para 1600 px em JPEG, assim qualquer foto da câmera ou galeria cabe e vai rápido.
 if(a.type!=='video'&&Platform.OS!=='web'){
  const ctx=ImageManipulator.manipulate(a.uri);
  if(a.width>1600||a.height>1600)ctx.resize(a.width>=a.height?{width:1600}:{height:1600});
  const image=await ctx.renderAsync();
  try{const out=await image.saveAsync({compress:0.7,format:SaveFormat.JPEG});removeTemporaryMedia(a.uri);return await readTemporary(out.uri,(a.fileName??'foto').replace(/\.[^.]+$/,'')+'.jpg','image/jpeg',undefined,undefined,maxBytes);}
  finally{image.release();ctx.release();}
 }
 return readTemporary(a.uri,a.fileName??(a.type==='video'?'video.mp4':'foto.jpg'),a.mimeType??(a.type==='video'?'video/mp4':'image/jpeg'),a.fileSize,a.file,maxBytes);
}
export async function exportMedia(bytes:Uint8Array,name:string,mime:string){
 const safe=cleanName(name).replace(/^\.+/,'arquivo');
 // Explicit user action: external copies are outside the app's control.
 if(Platform.OS==='web'){
  const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:mime}));
  const a=document.createElement('a');a.href=url;a.download=safe;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;
 }
 if(!await Sharing.isAvailableAsync())throw new Error('Compartilhamento indisponível.');
 const file=makeTempMedia(safe);
 try{file.create();file.write(bytes);await Sharing.shareAsync(file.uri,{mimeType:mime,dialogTitle:'Salvar ou abrir arquivo'});}finally{if(file.exists)file.delete();}
}
