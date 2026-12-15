import { collection, deleteDoc, doc, endAt, getDoc, getDocFromServer, getDocsFromServer, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, startAt, startAfter, updateDoc, where, writeBatch, runTransaction, type Timestamp, type QueryDocumentSnapshot, type DocumentData } from 'firebase/firestore';
import { geohashForLocation } from 'geofire-common';
import {notifySocial} from './pushNative';
import { auth,db } from './firebase';
import {chatV3Enabled,chatV3Url} from './chatV3Enabled';
import type { LatLng } from './geo';
import {MAX_RESULTS} from './discovery';
import {latestFirst} from './interactions';
import type { PublicProfile } from './profile';
import { seenFromSearch, type NearbySeen } from './nearbyPresence';

export const RADII = [10,25,50] as const;
const HASH = /^[0123456789bcdefghjkmnpqrstuvwxyz]{5}([0123456789bcdefghjkmnpqrstuvwxyz]{4})?$/;
// seen: online/visto por último no momento da busca (vem do servidor; vazio se a pessoa desligou a presença).
export type Nearby = { uid:string; profile:PublicProfile; km:number; m?:number; seen?:NearbySeen };
export type Relation = { id:string; from:string; to:string; createdAt?:Timestamp; updatedAt?:Timestamp; status?:'pending'|'accepted'|'declined' };
export type Kind = 'likes'|'requests';
// Célula de ~5 m. Só o dono e o servidor leem; os outros recebem apenas a distância.
export const discoveryCell = (pos:LatLng) => geohashForLocation(pos,9);
export const coarseDistance = (km:number) => km <= 5 ? 'Até 5 km' : 'Cerca de '+Math.ceil(km/5)*5+' km';
export function distanceText(row:{km:number;m?:number}){
  if(row.m===undefined)return coarseDistance(row.km);
  return row.m<1000?row.m+' m':(row.m/1000).toFixed(row.m%1000?1:0).replace('.',',')+' km';
}
export function relationId(from:string,to:string) {
  if(!from || !to || from===to || /[\\/:]/.test(from) || /[\\/:]/.test(to)) throw new Error('Contato inválido.');
  return from+':'+to;
}
export async function readProfile(uid:string) {
  const s=await getDoc(doc(db(),'profiles',uid));return s.exists()?s.data() as PublicProfile:null;
}
export async function readDiscovery(uid:string) {
  const s=await getDocFromServer(doc(db(),'discoveries',uid));const h=s.data()?.geohash;
  return typeof h==='string'&&HASH.test(h)?h:null;
}
export async function enableDiscovery(uid:string,pos:LatLng) {
  const geohash=discoveryCell(pos);
  await setDoc(doc(db(),'discoveries',uid),{geohash,updatedAt:serverTimestamp()});return geohash;
}
export async function disableDiscovery(uid:string) {await deleteDoc(doc(db(),'discoveries',uid));}
export async function findNearby(uid:string,hash:string,radius:number):Promise<Nearby[]> {
 if(!HASH.test(hash)||!RADII.some(r=>r===radius))throw Error('Filtro inválido.');
 if(!chatV3Enabled||!chatV3Url.startsWith('https://'))throw Error('Servidor seguro de descoberta não liberado.');
 const user=auth().currentUser;if(user?.uid!==uid)throw Error('Sessão alterada.');
 const token=await user.getIdToken();if(auth().currentUser?.uid!==uid)throw Error('Sessão alterada.');
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),20000);
 try{
  const response=await fetch(chatV3Url.replace(/\/$/,'')+'/discovery/nearby',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({radius}),signal:abort.signal,redirect:'error'});
  if(response.status===429)throw Error('Aguarde alguns minutos antes de consultar novamente.');
  if(!response.ok)throw Error('Descoberta indisponível. Atualize sua localização.');
  const data=await response.json() as {rows?:unknown};if(!Array.isArray(data.rows)||data.rows.length>MAX_RESULTS)throw Error('Resposta inválida.');
  const candidates=new Map<string,number>(),meters=new Map<string,number>(),seen=new Map<string,NearbySeen>();
  for(const item of data.rows){const s=item&&typeof item==='object'?seenFromSearch(item):undefined;if(!s||!item||typeof item.uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(item.uid)||item.uid===uid||!Number.isInteger(item.km)||item.km<5||item.km>radius||item.km%5!==0||candidates.has(item.uid)||(item.m!==undefined&&(!Number.isInteger(item.m)||item.m<5||item.m>radius*1000+1000)))throw Error('Resposta inválida.');candidates.set(item.uid,item.km);seen.set(item.uid,s);if(item.m!==undefined)meters.set(item.uid,item.m);}
  const rows:Nearby[]=[],sorted=[...candidates].sort((a,b)=>(meters.get(a[0])??a[1]*1000)-(meters.get(b[0])??b[1]*1000)||a[0].localeCompare(b[0]));
  for(let i=0;i<sorted.length;i+=20){
   if(auth().currentUser?.uid!==uid)throw Error('Sessão alterada.');
   const batch=await Promise.all(sorted.slice(i,i+20).map(async([id,km]):Promise<Nearby|null>=>{
    try{const snap=await getDocFromServer(doc(db(),'profiles',id));const profile=snap.exists()?snap.data() as PublicProfile:null;return profile?.visible?{uid:id,profile,km,seen:seen.get(id)??{online:false,lastSeen:null},...(meters.has(id)?{m:meters.get(id)}:{})}:null;}
    catch(e){if((e as {code?:string}).code==='permission-denied')return null;throw e;}
   }));rows.push(...batch.filter((row):row is Nearby=>row!==null));
  }
  if(auth().currentUser?.uid!==uid)throw Error('Sessão alterada.');return rows;
 }finally{clearTimeout(timer);}
}
export function watchRelations(kind:Kind,uid:string,field:'from'|'to',onData:(rows:Relation[])=>void,onError:(e:Error)=>void){
  return onSnapshot(query(collection(db(),kind),where(field,'==',uid),limit(100)),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)onData(latestFirst(s.docs.map(d=>({...d.data(),id:d.id} as Relation))));},onError);
}
export async function sendLike(from:string,to:string){const store=db(),ref=doc(store,'likes',relationId(from,to));await runTransaction(store,async tx=>{if(!(await tx.get(ref)).exists())tx.set(ref,{from,to,createdAt:serverTimestamp()});});void notifySocial('like',relationId(from,to)).catch(()=>{});}
export async function removeLike(from:string,to:string){await deleteDoc(doc(db(),'likes',relationId(from,to)));}
export async function sendRequest(from:string,to:string){const store=db(),ref=doc(store,'requests',relationId(from,to)),reverse=doc(store,'requests',relationId(to,from));await runTransaction(store,async tx=>{const own=await tx.get(ref),incoming=await tx.get(reverse);if(own.exists()||incoming.exists())return;tx.set(ref,{from,to,status:'pending',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});});void notifySocial('request',relationId(from,to)).catch(()=>{});}
export async function respond(id:string,status:'accepted'|'declined'){const store=db(),ref=doc(store,'requests',id);await runTransaction(store,async tx=>{const s=await tx.get(ref);if(!s.exists())throw new Error('A solicitação foi cancelada.');if(s.data().status===status)return;if(s.data().status!=='pending')throw new Error('A solicitação já foi respondida.');tx.update(ref,{status,updatedAt:serverTimestamp()});});if(status==='accepted')void notifySocial('accepted',id).catch(()=>{});}
export async function cancelRequest(id:string){const store=db(),ref=doc(store,'requests',id);await runTransaction(store,async tx=>{const s=await tx.get(ref);if(!s.exists())return;if(s.data().status!=='pending')throw new Error('A solicitação já foi respondida.');tx.delete(ref);});}
export function mutual(sent:Relation[],received:Relation[]){const ids=new Set(received.map(r=>r.from));return sent.filter(r=>ids.has(r.to));}

export type PrivateList = 'blocks'|'favorites';
export const REPORT_REASONS = [
 {id:'harassment',label:'Assédio ou ameaça'},
 {id:'spam',label:'Spam ou golpe'},
 {id:'underage',label:'Suspeita de menor de idade'},
 {id:'impersonation',label:'Perfil falso'},
 {id:'other',label:'Outro motivo'},
] as const;
export type ReportReason = typeof REPORT_REASONS[number]['id'];
export function watchPrivateList(kind:PrivateList,uid:string,onData:(ids:string[])=>void,onError:(e:Error)=>void){
 return onSnapshot(query(collection(db(),'users',uid,kind),limit(100)),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)onData(s.docs.map(d=>d.id));},onError);
}
export async function setPrivateItem(kind:PrivateList,uid:string,other:string,enabled:boolean){
 relationId(uid,other);
 const ref=doc(db(),'users',uid,kind,other);
 if(!enabled){await deleteDoc(ref);return;}
 await runTransaction(db(),async tx=>{if(!(await tx.get(ref)).exists())tx.set(ref,{createdAt:serverTimestamp()});});
}
export async function reportProfile(uid:string,other:string,reason:ReportReason){
 if(!REPORT_REASONS.some(r=>r.id===reason))throw new Error('Motivo inválido.');
 const store=db(),ref=doc(store,'reports',relationId(uid,other));
 await runTransaction(store,async tx=>{if(!(await tx.get(ref)).exists())tx.set(ref,{from:uid,to:other,reason,createdAt:serverTimestamp()});});
}
export async function setVisibility(uid:string,visible:boolean){
 const batch=writeBatch(db());
 batch.update(doc(db(),'profiles',uid),{visible,updatedAt:serverTimestamp()});
 if(!visible)batch.delete(doc(db(),'discoveries',uid));
 await batch.commit();
}

// Perfis relacionados são atualizados ao vivo e nunca renderizados a partir de cache não confirmado.
export function watchRelationProfile(uid:string,onData:(p:PublicProfile|null)=>void,onError:(e:Error)=>void,onCache?:()=>void){return onSnapshot(doc(db(),'profiles',uid),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)onData(s.exists()?s.data() as PublicProfile:null);else if(onCache)onCache();else onData(null);},onError);}
