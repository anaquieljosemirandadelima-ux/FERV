import { addDoc, collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, type Timestamp } from 'firebase/firestore';
import { db } from './firebase';

// Camada de transporte, NÃO implementação de criptografia.
// Não exportar para telas de produção até a integração de protocolo e armazenamento seguro de chaves.
export const ENVELOPE_FORMAT = 'ferv-e2ee-envelope-v1' as const;
export const MAX_ENVELOPE = 48000;
export type EncryptedMessage = {
 id:string;
 senderId:string;
 format:typeof ENVELOPE_FORMAT;
 ciphertext:string;
 createdAt:Timestamp|null;
};
export function validateEnvelope(ciphertext:string) {
 if(typeof ciphertext!=='string'||ciphertext.length<32||ciphertext.length>MAX_ENVELOPE||!/^[A-Za-z0-9+/=_-]+$/.test(ciphertext)){
  throw new Error('Envelope criptografado inválido.');
 }
}
export async function appendEncryptedMessage(requestId:string,senderId:string,ciphertext:string){
 validateEnvelope(ciphertext);
 return addDoc(collection(db(),'requests',requestId,'messages'),{senderId,format:ENVELOPE_FORMAT,ciphertext,createdAt:serverTimestamp()});
}
export function watchEncryptedMessages(requestId:string,onData:(messages:EncryptedMessage[])=>void,onError:(error:Error)=>void){
 return onSnapshot(query(collection(db(),'requests',requestId,'messages'),orderBy('createdAt','desc'),limit(100)),snapshot=>{
   onData(snapshot.docs.map(d=>({...d.data(),id:d.id} as EncryptedMessage)).reverse());
 },onError);
}
export async function saveConversationPreferences(uid:string,requestId:string,muted:boolean,archived:boolean){
 await setDoc(doc(db(),'users',uid,'conversationPreferences',requestId),{muted,archived,updatedAt:serverTimestamp()});
}
