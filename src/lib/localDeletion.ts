import AsyncStorage from '@react-native-async-storage/async-storage';
import {resetV3Store} from './chatV3Store';
import {vaultDelete} from './chatVault';
import {erasePeerPins} from './peerPins';

const PREFIX='ferv.localDeletion.confirmed.';
const validUid=(uid:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(uid);
function marker(uid:string){if(!validUid(uid))throw Error('Conta inválida.');return PREFIX+uid;}
const active=new Map<string,Promise<void>>();
// A sessão de conversas compartilhada se registra aqui para ser fechada antes de apagar o banco (o SDK recusa apagar banco aberto).
let closeSession:()=>Promise<void>=async()=>{};
export function registerSessionCloser(fn:()=>Promise<void>){closeSession=fn;}
export async function assertLocalDeletionNotPending(uid:string){
 if(active.has(uid)||await AsyncStorage.getItem(marker(uid))==='1')throw Error('A limpeza dos dados desta conta está pendente.');
}
async function erase(uid:string){
 // Account-specific keys only. Never clear AsyncStorage or other accounts' vaults.
 await closeSession();
 await resetV3Store(uid);
 const encoded=Array.from(uid,x=>x.codePointAt(0)!.toString(16)).join('.');
 await vaultDelete('ferv.chat.identity.v2.'+encoded);
 await erasePeerPins(uid);
 await AsyncStorage.multiRemove([
  'ferv.presence.'+uid,'ferv.push.enabled.'+uid,'ferv.push.token.'+uid,
  'ferv.push.synced.'+uid,'ferv:discovery-off:'+uid,'ferv.statusMuted.'+uid
 ]);
 // Horários de "visto por último" de contatos guardados neste aparelho.
 const seen=(await AsyncStorage.getAllKeys()).filter(k=>k.startsWith('ferv.seen.'));if(seen.length)await AsyncStorage.multiRemove(seen);
 // Retain the durable marker if any operation fails; retry is idempotent.
 await AsyncStorage.removeItem(marker(uid));
}
function run(uid:string){
 const old=active.get(uid);if(old)return old;
 const job=erase(uid).finally(()=>active.delete(uid));active.set(uid,job);return job;
}
// Invoke only after server acknowledgement or an authoritative deletion restriction.
export async function finishConfirmedLocalDeletion(uid:string){
 await AsyncStorage.setItem(marker(uid),'1');
 return run(uid);
}
// Recover even after Auth is deleted or the app restarts. No account sign-in required.
export async function resumeLocalDeletions(){
 const keys=await AsyncStorage.getAllKeys();
 for(const key of keys){
  if(!key.startsWith(PREFIX))continue;
  const uid=key.slice(PREFIX.length);
  if(validUid(uid)&&await AsyncStorage.getItem(key)==='1')await run(uid);
 }
}
