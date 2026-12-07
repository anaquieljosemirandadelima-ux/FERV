import {collection,doc,deleteDoc,limit,onSnapshot,query,serverTimestamp,setDoc,writeBatch} from 'firebase/firestore';
import {db} from './firebase';
import AsyncStorage from '@react-native-async-storage/async-storage';
export const presencePref=(uid:string)=>'ferv.presence.'+uid;
export const presenceEnabled=async(uid:string)=>await AsyncStorage.getItem(presencePref(uid))==='true';
export async function setPresencePreference(uid:string,on:boolean){await AsyncStorage.setItem(presencePref(uid),String(on));await updatePresence(uid,on);}
export async function updatePresence(uid:string,on:boolean){if(on)await setDoc(doc(db(),'presence',uid),{visible:true,activeAt:serverTimestamp()});else await deleteDoc(doc(db(),'presence',uid));}
export function watchPresence(uid:string,data:(active:boolean)=>void){return onSnapshot(doc(db(),'presence',uid),{includeMetadataChanges:true},s=>{const t=s.data()?.activeAt?.toMillis?.();data(!s.metadata.fromCache&&s.data()?.visible===true&&typeof t==='number'&&Date.now()-t<180000);},()=>data(false));}
export function watchReadEvents(uid:string,onData:(ids:string[])=>void,onError:(e:Error)=>void){return onSnapshot(query(collection(db(),'users',uid,'notificationReads'),limit(100)),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)onData(s.docs.map(d=>d.id));},onError);}
export async function markRead(uid:string,keys:string[]){const batch=writeBatch(db());for(const key of [...new Set(keys)].slice(0,100))batch.set(doc(db(),'users',uid,'notificationReads',key),{readAt:serverTimestamp()});await batch.commit();}
