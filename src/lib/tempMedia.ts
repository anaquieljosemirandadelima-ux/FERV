import {Directory,File,Paths} from 'expo-file-system';
import {randomUUID} from 'expo-crypto';
import {FERV_MEDIA_DIR,SDK_MEDIA_DIRS,isLegacyTempName,isOwnedTempUri} from './tempMediaPaths';
import {cleanName} from './mediaCrypto';
export function makeTempMedia(name:string){
 const dir=new Directory(Paths.cache,FERV_MEDIA_DIR);
 if(!dir.exists)dir.create({idempotent:true,intermediates:true});
 return new File(dir,randomUUID()+'-'+cleanName(name).replace(/^\.+/,'arquivo'));
}
export function removeTemporaryMedia(uri:string|null|undefined){
 if(!uri||!isOwnedTempUri(Paths.cache.uri,uri))return;
 const file=new File(uri);if(file.exists)file.delete();
}
// Only run during cold startup, before the router mounts a picker or recorder.
// These are disposable plaintext copies, not encrypted histories or gallery originals.
export async function clearTemporaryMediaAtStartup(){
 for(const entry of Paths.cache.list()){
  if(entry instanceof Directory&&([FERV_MEDIA_DIR,...SDK_MEDIA_DIRS] as readonly string[]).includes(entry.name))entry.delete();
  else if(entry instanceof File&&isLegacyTempName(entry.name))entry.delete();
 }
}
