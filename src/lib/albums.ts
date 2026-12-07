import { addDoc, collection, deleteDoc, doc, getDocFromServer, limit, onSnapshot, query, serverTimestamp, setDoc, Timestamp, updateDoc, where } from 'firebase/firestore';
import { db } from './firebase';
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
