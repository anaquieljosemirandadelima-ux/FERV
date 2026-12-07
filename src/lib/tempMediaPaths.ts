
// Only disposable FERV media and documented Expo media cache directories.
export const SDK_MEDIA_DIRS=['ImagePicker','DocumentPicker','Audio','ExpoAudio'] as const;
export const FERV_MEDIA_DIR='ferv-temp-media';
export function isLegacyTempName(name:string){return /^ferv-(?:preview-)?\d+-[^/\\]+$/.test(name);}
export function isOwnedTempUri(cache:string,uri:string){
 try{
  const root=cache.replace(/\/+$/,'')+'/',u=new URL(uri),c=new URL(root);
  if(u.protocol!=='file:'||u.host!==c.host||u.search||u.hash||!uri.startsWith(root))return false;
  const parts=uri.slice(root.length).split('/').map(x=>decodeURIComponent(x));
  if(parts.some(x=>!x||x==='.'||x==='..'||/[\/\\\x00-\x1f]/.test(x)))return false;
  return parts.length===1?isLegacyTempName(parts[0]):parts.length===2&&([FERV_MEDIA_DIR,...SDK_MEDIA_DIRS] as readonly string[]).includes(parts[0]);
 }catch{return false;}
}
