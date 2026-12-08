import {Platform} from 'react-native';
import * as Media from 'expo-media-library';
import {ImageManipulator,SaveFormat} from 'expo-image-manipulator';
import {readTemporaryFile,type PickedMedia} from './mediaPicker';
export type Recent={id:string;uri:string};
export type PhotoAccess='granted'|'denied'|'undetermined';
// Só fotos (permissão granular do Android 13+), pedida na hora de usar o painel de anexos.
const access=(r:Media.PermissionResponse):PhotoAccess=>r.granted?'granted':r.canAskAgain?'undetermined':'denied';
export async function photoAccess(ask:boolean):Promise<PhotoAccess>{
 if(Platform.OS==='web')return 'denied';
 return access(ask?await Media.requestPermissionsAsync(false,['photo']):await Media.getPermissionsAsync(false,['photo']));
}
export async function recentPhotos(count:number):Promise<Recent[]>{
 const assets=await new Media.Query().eq(Media.AssetField.MEDIA_TYPE,Media.MediaType.IMAGE).orderBy({key:Media.AssetField.CREATION_TIME,ascending:false}).limit(count).exe();
 return Promise.all(assets.map(async a=>({id:a.id,uri:await a.getUri()})));
}
// Foto recente: reduz para no máximo 1600 px em JPEG (fica abaixo do limite de 2 MB do servidor).
// O original na galeria não é tocado; a cópia reduzida é temporária e apagada depois da leitura.
export async function readRecent(id:string):Promise<PickedMedia>{
 const info=await new Media.Asset(id).getInfo();
 const ctx=ImageManipulator.manipulate(info.uri);
 if(info.width>1600||info.height>1600)ctx.resize(info.width>=info.height?{width:1600}:{height:1600});
 const image=await ctx.renderAsync();
 try{const out=await image.saveAsync({compress:0.7,format:SaveFormat.JPEG});return await readTemporaryFile(out.uri,(info.filename.replace(/\.[^.]+$/,'')||'foto')+'.jpg','image/jpeg');}
 finally{image.release();ctx.release();}
}
