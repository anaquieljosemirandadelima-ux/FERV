import {collection,doc,deleteDoc,limit,onSnapshot,orderBy,query,serverTimestamp,setDoc,writeBatch} from 'firebase/firestore';
import {db} from './firebase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {serverNow} from './serverClock';
/** Online = último sinal há menos de 60 s (o app manda sinal a cada 25 s), medido pela hora do servidor. */
export const ONLINE_MS=60000;
export const presencePref=(uid:string)=>'ferv.presence.'+uid;
// Online e "visto por último" ficam ligados por padrão; a pessoa pode desligar no Perfil.
export const presenceEnabled=async(uid:string)=>await AsyncStorage.getItem(presencePref(uid))!=='false';
export async function setPresencePreference(uid:string,on:boolean){if(!on)await AsyncStorage.setItem(presencePref(uid),'false');await updatePresence(uid,on);if(on)await AsyncStorage.setItem(presencePref(uid),'true');}
export async function updatePresence(uid:string,on:boolean){if(on)await setDoc(doc(db(),'presence',uid),{visible:true,online:true,activeAt:serverTimestamp()});else await deleteDoc(doc(db(),'presence',uid));}
/** App foi para segundo plano: guarda a hora como "visto por último". */
export async function leavePresence(uid:string){await setDoc(doc(db(),'presence',uid),{visible:true,online:false,activeAt:serverTimestamp()});}
export type Seen={online:boolean;lastSeen:number|null};
// "Visto por último" nunca some: guarda o último horário conhecido de cada contato (memória + aparelho)
// e, se a leitura cair (rede, token renovado), volta a ouvir sozinho em alguns segundos.
const lastSeenCache=new Map<string,number>();
const seenKey=(uid:string)=>'ferv.seen.'+uid;
export function watchSeen(uid:string,data:(s:Seen)=>void){
 let timer:ReturnType<typeof setTimeout>|undefined,retry:ReturnType<typeof setTimeout>|undefined,stop=()=>{},live=true,delay=2000;
 const known=()=>lastSeenCache.get(uid)??null;
 const remember=(t:number)=>{if(t>(lastSeenCache.get(uid)??0)){lastSeenCache.set(uid,t);void AsyncStorage.setItem(seenKey(uid),String(t)).catch(()=>{});}};
 if(known())data({online:false,lastSeen:known()});
 else void AsyncStorage.getItem(seenKey(uid)).then(v=>{const t=Number(v);if(live&&t>0&&!known()){lastSeenCache.set(uid,t);data({online:false,lastSeen:t});}}).catch(()=>{});
 const listen=()=>{stop=onSnapshot(doc(db(),'presence',uid),{includeMetadataChanges:true},s=>{
  delay=2000;if(s.metadata.fromCache&&!s.exists())return;clearTimeout(timer);
  const d=s.data(),t=d?.activeAt?.toMillis?.();
  // A pessoa desligou o visto por último (documento apagado ou oculto): respeita e esquece o horário guardado.
  if(!s.metadata.fromCache&&(!s.exists()||d?.visible!==true)){lastSeenCache.delete(uid);void AsyncStorage.removeItem(seenKey(uid)).catch(()=>{});data({online:false,lastSeen:null});return;}
  if(d?.visible!==true||typeof t!=='number'){data({online:false,lastSeen:known()});return;}
  remember(t);
  const left=d.online===false?0:ONLINE_MS-(serverNow()-t);data({online:left>0,lastSeen:t});
  if(left>0)timer=setTimeout(()=>data({online:false,lastSeen:t}),left);
 },()=>{clearTimeout(timer);data({online:false,lastSeen:known()});if(live){retry=setTimeout(listen,delay);delay=Math.min(delay*2,60000);}});};
 listen();
 return()=>{live=false;clearTimeout(timer);clearTimeout(retry);stop();};
}
export function seenText(s:Seen){if(s.online)return 'Online';if(!s.lastSeen)return '';const d=new Date(s.lastSeen),now=new Date(),hm=d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});const days=Math.floor((new Date(now.toDateString()).getTime()-new Date(d.toDateString()).getTime())/86400000);return 'Visto por último '+(days<=0?'hoje às '+hm:days===1?'ontem às '+hm:'em '+d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})+' às '+hm);}
export function watchPresence(uid:string,data:(active:boolean)=>void){let timer:ReturnType<typeof setTimeout>|undefined;const stop=onSnapshot(doc(db(),'presence',uid),{includeMetadataChanges:true},s=>{clearTimeout(timer);const t=s.data()?.activeAt?.toMillis?.(),left=typeof t==='number'?300000-(serverNow()-t):0;const online=!s.metadata.fromCache&&s.data()?.visible===true&&s.data()?.online!==false&&left>0;data(online);if(online)timer=setTimeout(()=>data(false),left);},()=>{clearTimeout(timer);data(false);});return()=>{clearTimeout(timer);stop();};}
export function watchReadEvents(uid:string,onData:(ids:string[])=>void,onError:(e:Error)=>void){return onSnapshot(query(collection(db(),'users',uid,'notificationReads'),orderBy('readAt','desc'),limit(100)),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)onData(s.docs.map(d=>d.id));},onError);}
export async function markRead(uid:string,keys:string[]){const batch=writeBatch(db());for(const key of [...new Set(keys)].slice(0,100))batch.set(doc(db(),'users',uid,'notificationReads',key),{readAt:serverTimestamp()});await batch.commit();}

export type Activity={key:string;other:string;message:string;time:number;requestId?:string};
export function watchActivity(uid:string,onData:(rows:Activity[])=>void,onError:(e:Error)=>void){return onSnapshot(query(collection(db(),'users',uid,'activity'),orderBy('createdAt','desc'),limit(100)),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)onData(s.docs.map(d=>({key:d.id,other:d.data().actor,message:d.data().kind==='like'?'Curtiu seu perfil':d.data().kind==='request'?'Enviou uma solicitação de conversa':d.data().kind==='accepted'?'Aceitou sua solicitação':d.data().kind==='call'?((d.data().mode==='video'?'Chamada de vídeo':'Chamada de áudio')+' · '+(d.data().direction==='outgoing'?'realizada':'recebida')+({ringing:'',accepted:' · atendida',declined:' · recusada',missed:' · não atendida',ended:' · encerrada'}[d.data().callState as 'ringing'|'accepted'|'declined'|'missed'|'ended']??'')):'Enviou uma mensagem',time:d.data().createdAt,requestId:d.data().requestId})));else onData([]);},onError);}

export function watchReadThrough(uid:string,onData:(t:number)=>void,onError:(e:Error)=>void){return onSnapshot(doc(db(),'users',uid,'notificationPrefs','state'),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)onData(s.data()?.readThrough?.toMillis?.()??0);},onError);}
export async function markAllRead(uid:string){await setDoc(doc(db(),'users',uid,'notificationPrefs','state'),{readThrough:serverTimestamp()});}
