import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import {Platform} from 'react-native';
import {doc,getDocFromServer,runTransaction,serverTimestamp} from 'firebase/firestore';
import {auth,db} from './firebase';
import {hex,unhex,keyPair,validPublicKey} from './chatCrypto';
export type Identity={publicKey:string;secret:Uint8Array};
const options={keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY};
function safeId(uid:string){return Array.from(uid,x=>x.codePointAt(0)!.toString(16)).join('.');}
function identityKey(uid:string){return 'ferv.chat.identity.v2.'+safeId(uid);}
function peerKey(uid:string,peer:string){return 'ferv.chat.peer.v2.'+safeId(uid)+'.'+safeId(peer);}
function assertUser(uid:string){if(auth().currentUser?.uid!==uid)throw new Error('Sessão alterada. Entre novamente.');}
export async function readPublicKey(uid:string){
 const s=await getDocFromServer(doc(db(),'chatKeys',uid));if(!s.exists())return null;
 const key=s.data().publicKey;validPublicKey(key);return key as string;
}
const pending=new Map<string,Promise<Identity>>();
async function initialize(uid:string):Promise<Identity>{
 assertUser(uid);
 if(Platform.OS==='web'||!await SecureStore.isAvailableAsync())throw new Error('Chat criptografado disponível apenas no aplicativo instalado com armazenamento seguro.');
 const remote=await readPublicKey(uid),storageKey=identityKey(uid);
 let raw=await SecureStore.getItemAsync(storageKey,options);
 if(!raw){
  if(remote)throw new Error('A chave deste perfil está em outro aparelho. Não é possível recuperar o histórico sem a chave original.');
  raw=hex(await Crypto.getRandomBytesAsync(32));
  assertUser(uid);await SecureStore.setItemAsync(storageKey,raw,options);
 }
 const secret=unhex(raw,32),publicKey=hex(keyPair(secret).publicKey);
 if(remote&&remote!==publicKey)throw new Error('A chave deste aparelho não corresponde à chave cadastrada.');
 assertUser(uid);
 const store=db(),ref=doc(store,'chatKeys',uid);
 await runTransaction(store,async tx=>{const s=await tx.get(ref);if(s.exists()){if(s.data().publicKey!==publicKey)throw new Error('Chave de outro aparelho detectada.');return;}tx.set(ref,{publicKey,createdAt:serverTimestamp()});});
 return {publicKey,secret};
}
export function ensureIdentity(uid:string){
 const existing=pending.get(uid);if(existing)return existing;
 const p=initialize(uid).finally(()=>pending.delete(uid));pending.set(uid,p);return p;
}
export async function isVerified(uid:string,peer:string,key:string){
 assertUser(uid);validPublicKey(key);const pin=await SecureStore.getItemAsync(peerKey(uid,peer),options);
 if(pin&&pin!==key)throw new Error('A chave do contato mudou. Conversa bloqueada.');
 return pin===key;
}
export async function verifyPeer(uid:string,peer:string,key:string){
 assertUser(uid);validPublicKey(key);const pin=await SecureStore.getItemAsync(peerKey(uid,peer),options);
 if(pin&&pin!==key)throw new Error('A chave do contato mudou. Conversa bloqueada.');
 await SecureStore.setItemAsync(peerKey(uid,peer),key,options);
}
