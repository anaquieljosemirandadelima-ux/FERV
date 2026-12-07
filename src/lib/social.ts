import { collection, deleteDoc, doc, endAt, getDoc, getDocFromServer, getDocsFromServer, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, startAt, startAfter, updateDoc, where, writeBatch, runTransaction, type Timestamp, type QueryDocumentSnapshot, type DocumentData } from 'firebase/firestore';
import { geohashForLocation } from 'geofire-common';
import {notifySocial} from './pushNative';
import { db } from './firebase';
import { cellCenter, distanceKm, queryBounds, type LatLng } from './geo';
import {freshDiscovery,MAX_RESULTS} from './discovery';
import {latestFirst} from './interactions';
import type { PublicProfile } from './profile';

export const RADII = [10,25,50] as const;
const HASH = /^[0123456789bcdefghjkmnpqrstuvwxyz]{5}$/;
export type Nearby = { uid:string; profile:PublicProfile; km:number };
export type Relation = { id:string; from:string; to:string; createdAt?:Timestamp; updatedAt?:Timestamp; status?:'pending'|'accepted'|'declined' };
export type Kind = 'likes'|'requests';
export const discoveryCell = (pos:LatLng) => geohashForLocation(pos,5);
export const coarseDistance = (km:number) => km < 5 ? 'Até 5 km' : 'Cerca de '+Math.ceil(km/5)*5+' km';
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
  if(!HASH.test(hash)||!RADII.some(r=>r===radius))throw new Error('Filtro inválido.');
  const center=cellCenter(hash);
  const bounds=queryBounds(center,radius+5);
  const ranges=[...new Map(bounds.map(([a,b])=>[a.slice(0,5)+':'+b.slice(0,5),[a.slice(0,5),b.slice(0,5)+'~']])).values()];
  // Paginação limitada: até três páginas por intervalo, sem depender de índices compostos.
  const snapshots=await Promise.all(ranges.map(async([a,b])=>{
    const docs:QueryDocumentSnapshot<DocumentData>[]=[];
    let cursor:QueryDocumentSnapshot<DocumentData>|undefined;
    for(let page=0;page<3;page++){
      const base=collection(db(),'discoveries');
      const q=cursor?query(base,orderBy('geohash'),startAfter(cursor),endAt(b),limit(100)):query(base,orderBy('geohash'),startAt(a),endAt(b),limit(100));
      const snap=await getDocsFromServer(q);docs.push(...snap.docs);
      if(snap.size<100)break;cursor=snap.docs[snap.docs.length-1];
    }
    return docs;
  }));
  const candidates=new Map<string,number>();
  for(const s of snapshots)for(const item of s){
    const d=item.data();if(item.id===uid||typeof d.geohash!=='string'||!HASH.test(d.geohash))continue;
    const time=d.updatedAt?.toMillis?.();
    if(!freshDiscovery(time))continue;
    const km=distanceKm(center,cellCenter(d.geohash));if(km<=radius)candidates.set(item.id,km);
  }
  const rows:Nearby[]=[];
  const sorted=[...candidates].sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0])).slice(0,300);
  for(let i=0;i<sorted.length&&rows.length<MAX_RESULTS;i+=20){
  const batch=await Promise.all(sorted.slice(i,i+20).map(async([id,km])=>{
    try{const snap=await getDocFromServer(doc(db(),'profiles',id));const profile=snap.exists()?snap.data() as PublicProfile:null;return profile?.visible?{uid:id,profile,km}:null;}
    catch(e){if((e as {code?:string}).code==='permission-denied')return null;throw e;}
  }));
  rows.push(...batch.filter((row):row is Nearby=>row!==null));
  }
  return rows.slice(0,MAX_RESULTS);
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
