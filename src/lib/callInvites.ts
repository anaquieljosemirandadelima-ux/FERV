import {doc,onSnapshot} from 'firebase/firestore';
import {db} from './firebase';
import {activeInvite,type CallInvite} from './callProtocol';
export function watchCallInvite(uid:string,data:(invite:CallInvite|null)=>void){
 let timer:ReturnType<typeof setTimeout>|undefined;
 const stop=onSnapshot(doc(db(),'chatV3CallInvites',uid),{includeMetadataChanges:true},s=>{clearTimeout(timer);const v=s.data();if(!s.metadata.fromCache&&activeInvite(v)){data(v);timer=setTimeout(()=>data(null),Math.max(0,v.expiresAt-Date.now()));}else data(null);},()=>{clearTimeout(timer);data(null);});
 return()=>{clearTimeout(timer);stop();};
}
