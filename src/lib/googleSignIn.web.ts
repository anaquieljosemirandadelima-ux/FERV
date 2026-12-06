import {GoogleAuthProvider,signInWithPopup,signOut as fbSignOut} from 'firebase/auth';
import {auth} from './firebase';
let pending:Promise<boolean>|null=null;
export function signInWithGoogle():Promise<boolean>{
 if(pending)return pending;
 const provider=new GoogleAuthProvider();
 provider.setCustomParameters({prompt:'select_account'});
 pending=signInWithPopup(auth(),provider).then(()=>true).catch((e:unknown)=>{
 const code=(e as {code?:string})?.code;
 if(code==='auth/popup-closed-by-user'||code==='auth/cancelled-popup-request')return false;
 throw e;
 }).finally(()=>{pending=null;});
 return pending;
}
export async function signOut(){await fbSignOut(auth());}
