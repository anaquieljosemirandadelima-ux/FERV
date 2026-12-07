import {auth} from './firebase';
import {requestDeletion} from './moderation';
import {finishConfirmedLocalDeletion} from './localDeletion';
import {signOut} from './googleSignIn';

export async function finishDeletionOnDevice(uid:string){
 if(auth().currentUser?.uid!==uid)throw Error('Sessão alterada.');
 await finishConfirmedLocalDeletion(uid);
 if(auth().currentUser?.uid===uid)await signOut();
}
export async function deleteAccount(){
 const uid=auth().currentUser?.uid;if(!uid)throw Error('Sessão indisponível.');
 const result=await requestDeletion();
 if(result.status!=='pending'&&result.status!=='completed')throw Error('A exclusão não foi confirmada pelo servidor.');
 // Persist the acknowledged cleanup even if Auth changes during the request.
 await finishConfirmedLocalDeletion(uid);
 if(auth().currentUser?.uid===uid)await signOut();
 return result;
}
