import {collection,doc,getDocFromServer,getDocsFromServer,limit,onSnapshot,orderBy,query,serverTimestamp,setDoc,startAfter,type QueryDocumentSnapshot,type DocumentData,type Timestamp} from 'firebase/firestore';
import * as Crypto from 'expo-crypto';
import {auth,db} from './firebase';
import {CHAT_FORMAT,seal,open,type ChatPayload} from './chatCrypto';
import {type Identity} from './chatKeys';
import type {Relation} from './social';
export type Envelope={id:string;senderId:string;format:string;ciphertext:string;createdAt?:Timestamp;pending:boolean};
export type ChatPage={rows:Envelope[];cursor:QueryDocumentSnapshot<DocumentData>|null;more:boolean};
export type Preferences={muted:boolean;archived:boolean};
const messages=(requestId:string)=>collection(db(),'requests',requestId,'messages');
export async function getAcceptedContact(requestId:string,uid:string){
 const s=await getDocFromServer(doc(db(),'requests',requestId));if(!s.exists())throw new Error('Conversa não encontrada.');
 const r={...s.data(),id:s.id} as Relation;
 if(r.status!=='accepted'||(r.from!==uid&&r.to!==uid))throw new Error('Conversa indisponível.');
 return r;
}
function page(docs:QueryDocumentSnapshot<DocumentData>[]):ChatPage{
 return {rows:docs.map(d=>({...d.data(),id:d.id,pending:d.metadata.hasPendingWrites} as Envelope)),cursor:docs[docs.length-1]??null,more:docs.length===50};
}
export function watchMessages(id:string,onData:(p:ChatPage)=>void,onError:(e:Error)=>void){
 return onSnapshot(query(messages(id),orderBy('createdAt','desc'),limit(50)),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)onData(page(s.docs));},onError);
}
export async function olderMessages(id:string,cursor:QueryDocumentSnapshot<DocumentData>){
 const s=await getDocsFromServer(query(messages(id),orderBy('createdAt','desc'),startAfter(cursor),limit(50)));return page(s.docs);
}
export async function sendText(requestId:string,uid:string,peer:string,text:string,identity:Identity,peerPublic:string){
 if(auth().currentUser?.uid!==uid)throw new Error('Sessão alterada.');
 const ref=doc(messages(requestId));
 const nonce=await Crypto.getRandomBytesAsync(24);
 const ciphertext=seal({v:2,requestId,id:ref.id,from:uid,to:peer,text:text.trim()},identity.secret,peerPublic,nonce);
 if(auth().currentUser?.uid!==uid)throw new Error('Sessão alterada.');
 await setDoc(ref,{senderId:uid,format:CHAT_FORMAT,ciphertext,createdAt:serverTimestamp()});
}
export function decodeMessage(e:Envelope,requestId:string,uid:string,peer:string,identity:Identity,peerPublic:string){
 if(e.format!==CHAT_FORMAT||![uid,peer].includes(e.senderId))throw new Error('Formato de mensagem indisponível.');
 const expected:Omit<ChatPayload,'text'>={v:2,requestId,id:e.id,from:e.senderId,to:e.senderId===uid?peer:uid};
 return open(e.ciphertext,identity.secret,peerPublic,expected);
}
export function mergeMessages(a:Envelope[],b:Envelope[]){
 const m=new Map(a.map(e=>[e.id,e]));for(const e of b)m.set(e.id,e);
 return [...m.values()].sort((x,y)=>(x.createdAt?.toMillis()??Number.MAX_SAFE_INTEGER)-(y.createdAt?.toMillis()??Number.MAX_SAFE_INTEGER)||x.id.localeCompare(y.id));
}
export function watchPreferences(uid:string,id:string,onData:(p:Preferences)=>void,onError:(e:Error)=>void){
 return onSnapshot(doc(db(),'users',uid,'conversationPreferences',id),s=>{const d=s.data();onData({muted:d?.muted===true,archived:d?.archived===true});},onError);
}
export function savePreferences(uid:string,id:string,p:Preferences){
 return setDoc(doc(db(),'users',uid,'conversationPreferences',id),{...p,updatedAt:serverTimestamp()});
}
export function watchAllPreferences(uid:string,onData:(p:Record<string,Preferences>)=>void,onError:(e:Error)=>void){
 return onSnapshot(query(collection(db(),'users',uid,'conversationPreferences'),limit(100)),s=>onData(Object.fromEntries(s.docs.map(d=>[d.id,{muted:d.data().muted===true,archived:d.data().archived===true}]))),onError);
}
