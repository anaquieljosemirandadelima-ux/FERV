import {doc,onSnapshot} from 'firebase/firestore';
import {db} from './firebase';
export function watchChatWake(uid:string,onWake:()=>void,onError:()=>void){
 return onSnapshot(doc(db(),'chatV3Wake',uid),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)onWake();},onError);
}
