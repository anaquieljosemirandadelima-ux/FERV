import {generateIdentityKeyPair} from '@open-e2ee/signal-protocol-sdk/keys';
import {base64ToBytes} from '@open-e2ee/signal-protocol-sdk/encoding';
import * as Crypto from 'expo-crypto';
import {Platform} from 'react-native';
import {auth} from './firebase';
import {openV3Store} from './chatV3Store';
import {assertLocalDeletionNotPending} from './localDeletion';
import {chatV3Url} from './chatV3Enabled';
import {diag} from './diagLog';
import {createChatV3Transport} from './chatV3Transport';
import {ChatV3Runtime} from './chatV3Core';
export {ChatV3Runtime,type LocalChatMessage} from './chatV3Core';
const hash=(s:string)=>Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,s);
function prepareRandom(){
 // Expo native CSPRNG, never Math.random. Web already requires secure context.
 if(Platform.OS!=='web'&&typeof globalThis.crypto?.getRandomValues!=='function'){
  if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:{}});
  Object.defineProperty(globalThis.crypto,'getRandomValues',{value:Crypto.getRandomValues});
 }
 if(typeof globalThis.crypto?.getRandomValues!=='function')throw new Error('Fonte de aleatoriedade segura indisponível.');
}
function assertSession(uid:string){if(auth().currentUser?.uid!==uid)throw new Error('Sessão alterada.');}
export async function openChatV3(uid:string){
 assertSession(uid);await assertLocalDeletionNotPending(uid);assertSession(uid);prepareRandom();const storage=await openV3Store(uid);
 try{
  await assertLocalDeletionNotPending(uid);assertSession(uid);
  let identity=await storage.getIdentityKey();if(!identity){identity=await generateIdentityKeyPair();await storage.storeIdentityKey(identity);await storage.setLocalRegistrationId(identity.registrationId);}
  const seed=base64ToBytes(identity.signingKey.privateKey);if(seed.length!==32)throw new Error('Chave de assinatura inválida.');
  const transport=createChatV3Transport({url:chatV3Url,uid,seed,hash,random:Crypto.getRandomBytes,trace:(op,ok,ms,status)=>diag('chat.'+op,ok,ms,status),getToken:async()=>{assertSession(uid);return auth().currentUser!.getIdToken();}});
  seed.fill(0);
  return new ChatV3Runtime(uid,storage,transport,{hash,random:Crypto.getRandomBytesAsync,assertSession:()=>assertSession(uid)});
 }catch(e){await storage.close();throw e;}
}
