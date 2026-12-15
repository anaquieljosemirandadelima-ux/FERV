import { addDoc, collection, deleteDoc, doc, getDocFromServer, limit, onSnapshot, query, serverTimestamp, setDoc, Timestamp, updateDoc, where } from 'firebase/firestore';
import { auth, db } from './firebase';
import { chatV3Enabled, chatV3Url } from './chatV3Enabled';
export const ALBUM_DAYS = [1,7,30] as const;
export type Album = {id:string;owner:string;title:string;archived:boolean};
export type AlbumShare = {id:string;owner:string;viewer:string;albumId:string;expiresAt:Timestamp};
export function cleanTitle(value:string){
 const title=value.trim();if(!title||title.length>60)throw new Error('Informe um nome de até 60 caracteres.');return title;
}
export function shareId(owner:string,albumId:string,viewer:string){
 if(!owner||!albumId||!viewer||owner===viewer||[owner,albumId,viewer].some(x=>x.includes(':')||x.includes('/')))throw new Error('Autorização inválida.');
 return [owner,albumId,viewer].join(':');
}
export function expiry(days:number,now=Date.now()){
 if(!ALBUM_DAYS.some(x=>x===days))throw new Error('Prazo inválido.');
 // Margem contra diferença de relógio no limite de 30 dias.
 return Timestamp.fromMillis(now+days*86400000-60000);
}
export function watchAlbums(owner:string,data:(rows:Album[])=>void,error:(e:Error)=>void){
 return onSnapshot(query(collection(db(),'albums'),where('owner','==',owner),limit(100)),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)data(s.docs.map(d=>({...d.data(),id:d.id} as Album)).filter(a=>!a.archived));else data([]);},error);
}
export function watchShares(uid:string,field:'owner'|'viewer',data:(rows:AlbumShare[])=>void,error:(e:Error)=>void){
 return onSnapshot(query(collection(db(),'albumShares'),where(field,'==',uid),limit(100)),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)data(s.docs.map(d=>({...d.data(),id:d.id} as AlbumShare)));else data([]);},error);
}
export async function createAlbum(owner:string,title:string){
 return addDoc(collection(db(),'albums'),{owner,title:cleanTitle(title),archived:false,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
}
export async function renameAlbum(id:string,title:string){await updateDoc(doc(db(),'albums',id),{title:cleanTitle(title),updatedAt:serverTimestamp()});}
export async function archiveAlbum(id:string){await updateDoc(doc(db(),'albums',id),{archived:true,updatedAt:serverTimestamp()});}
export async function grantAlbum(owner:string,albumId:string,viewer:string,days:number){
 await setDoc(doc(db(),'albumShares',shareId(owner,albumId,viewer)),{owner,albumId,viewer,expiresAt:expiry(days),createdAt:serverTimestamp()});
}
export async function revokeAlbum(id:string){await deleteDoc(doc(db(),'albumShares',id));}
export async function readSharedAlbum(id:string){
 const s=await getDocFromServer(doc(db(),'albums',id));return s.exists()?({...s.data(),id:s.id} as Album):null;
}

export function watchSharedAlbum(id:string,data:(a:Album|null)=>void,error:(e:Error)=>void){return onSnapshot(doc(db(),'albums',id),{includeMetadataChanges:true},s=>data(!s.metadata.fromCache&&s.exists()?({...s.data(),id:s.id} as Album):null),error);}

/** Quantos itens cada álbum ativo do dono tem (só a contagem; o servidor não devolve nada do conteúdo cifrado). Null se indisponível. */
export async function fetchAlbumCounts():Promise<Record<string,number>|null>{
 const user=auth().currentUser;if(!chatV3Enabled||!chatV3Url.startsWith('https://')||!user)return null;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{
  const r=await fetch(chatV3Url.replace(/\/$/,'')+'/albums/counts',{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:'{}',signal:controller.signal,redirect:'error'});
  if(!r.ok)return null;const body=await r.json() as {counts?:unknown};const c=body?.counts;
  if(!c||typeof c!=='object'||Array.isArray(c))return null;
  return Object.fromEntries(Object.entries(c as Record<string,unknown>).filter((e):e is [string,number]=>Number.isSafeInteger(e[1])&&(e[1] as number)>=0));
 }catch{return null;}finally{clearTimeout(timer);}
}
export const itemsLabel=(n:number)=>n===0?'Nenhum item':n===1?'1 item':n+' itens';
