import AsyncStorage from '@react-native-async-storage/async-storage';
import {vaultGet,vaultSet,vaultDelete,vaultDeletePrefix} from './chatVault';
const safeId=(id:string)=>Array.from(id,x=>x.codePointAt(0)!.toString(16)).join('.');
const valid=(id:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(id);
function prefix(uid:string){
 if(!valid(uid))throw Error('Conta inválida.');
 return 'ferv.chat.peer.v3.'+safeId(uid)+'_';
}
function key(uid:string,peer:string){
 if(!valid(peer)||peer===uid)throw Error('Contato inválido.');
 return prefix(uid)+safeId(peer);
}
const legacy=(uid:string,peer:string)=>'ferv.chat.peer.v2.'+safeId(uid)+'.'+safeId(peer);
const indexPrefix='ferv.pin.index.';
const blocked='ferv.localDeletion.confirmed.';
const pending=new Map<string,Promise<unknown>>();
function serial<T>(uid:string,fn:()=>Promise<T>):Promise<T>{
 const next=(pending.get(uid)??Promise.resolve()).catch(()=>{}).then(fn);
 pending.set(uid,next);void next.finally(()=>{if(pending.get(uid)===next)pending.delete(uid);}).catch(()=>{});
 return next;
}
async function check(uid:string){
 if(await AsyncStorage.getItem(blocked+uid)==='1')throw Error('Limpeza da conta em andamento.');
}
export function readPeerPin(uid:string,peer:string,publicKey:string){
 return serial(uid,async()=>{
  await check(uid);const k=key(uid,peer),current=await vaultGet(k),old=await vaultGet(legacy(uid,peer));
  if((current&&current!==publicKey)||(!current&&old&&old!==publicKey))throw Error('A chave do contato mudou. Conversa bloqueada.');
  return current===publicKey;
 });
}
export function savePeerPin(uid:string,peer:string,publicKey:string){
 return serial(uid,async()=>{
  await check(uid);const k=key(uid,peer),current=await vaultGet(k),old=await vaultGet(legacy(uid,peer));
  if((current&&current!==publicKey)||(!current&&old&&old!==publicKey))throw Error('A chave do contato mudou. Conversa bloqueada.');
  await AsyncStorage.setItem(indexPrefix+k,'1');await check(uid);await vaultSet(k,publicKey);
 });
}
export function erasePeerPins(uid:string){
 return serial(uid,async()=>{
  const p=prefix(uid),entries=(await AsyncStorage.getAllKeys()).filter(k=>k.startsWith(indexPrefix+p));
  for(const entry of entries){await vaultDelete(entry.slice(indexPrefix.length));await AsyncStorage.removeItem(entry);}
  await vaultDeletePrefix(p);
 });
}
