import {collection,doc,deleteDoc,limit,onSnapshot,orderBy,query,serverTimestamp,setDoc,writeBatch} from 'firebase/firestore';
import {db} from './firebase';
import AsyncStorage from '@react-native-async-storage/async-storage';
export const presencePref=(uid:string)=>'ferv.presence.'+uid;
export const presenceEnabled=async(uid:string)=>await AsyncStorage.getItem(presencePref(uid))==='true';
export async function setPresencePreference(uid:string,on:boolean){if(!on)await AsyncStorage.setItem(presencePref(uid),'false');await updatePresence(uid,on);if(on)await AsyncStorage.setItem(presencePref(uid),'true');}
export async function updatePresence(uid:string,on:boolean){if(on)await setDoc(doc(db(),'presence',uid),{visible:true,activeAt:serverTimestamp()});else await deleteDoc(doc(db(),'presence',uid));}
export function watchPresence(uid:string,data:(active:boolean)=>void){let timer:ReturnType<typeof setTimeout>|undefined;const stop=onSnapshot(doc(db(),'presence',uid),{includeMetadataChanges:true},s=>{clearTimeout(timer);const t=s.data()?.activeAt?.toMillis?.(),left=typeof t==='number'?300000-(Date.now()-t):0;const online=!s.metadata.fromCache&&s.data()?.visible===true&&left>0;data(online);if(online)timer=setTimeout(()=>data(false),left);},()=>{clearTimeout(timer);data(false);});return()=>{clearTimeout(timer);stop();};}
export function watchReadEvents(uid:string,onData:(ids:string[])=>void,onError:(e:Error)=>void){return onSnapshot(query(collection(db(),'users',uid,'notificationReads'),orderBy('readAt','desc'),limit(100)),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)onData(s.docs.map(d=>d.id));},onError);}
export async function markRead(uid:string,keys:string[]){const batch=writeBatch(db());for(const key of [...new Set(keys)].slice(0,100))batch.set(doc(db(),'users',uid,'notificationReads',key),{readAt:serverTimestamp()});await batch.commit();}

export type Activity={key:string;other:string;message:string;time:number;requestId?:string};
export function watchActivity(uid:string,onData:(rows:Activity[])=>void,onError:(e:Error)=>void){return onSnapshot(query(collection(db(),'users',uid,'activity'),orderBy('createdAt','desc'),limit(100)),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)onData(s.docs.map(d=>({key:d.id,other:d.data().actor,message:d.data().kind==='like'?'Curtiu seu perfil':d.data().kind==='request'?'Enviou uma solicitação de conversa':d.data().kind==='accepted'?'Aceitou sua solicitação':d.data().kind==='call'?'Tentou ligar para você':'Enviou uma mensagem',time:d.data().createdAt,requestId:d.data().requestId})));else onData([]);},onError);}

export function watchReadThrough(uid:string,onData:(t:number)=>void,onError:(e:Error)=>void){return onSnapshot(doc(db(),'users',uid,'notificationPrefs','state'),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)onData(s.data()?.readThrough?.toMillis?.()??0);},onError);}
export async function markAllRead(uid:string){await setDoc(doc(db(),'users',uid,'notificationPrefs','state'),{readThrough:serverTimestamp()});}
