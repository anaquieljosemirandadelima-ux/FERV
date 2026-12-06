import { GoogleAuthProvider, signInWithCredential, signOut as fbSignOut } from 'firebase/auth';
import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
import { Platform } from 'react-native';
import { auth } from './firebase';
let configured = false;
let pending: Promise<boolean> | null = null;
function setup() {
 if(configured)return;
 const webClientId=process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
 if(!webClientId)throw new Error('Login Google não configurado nesta versão.');
 GoogleSignin.configure({webClientId});
 configured=true;
}
async function signIn():Promise<boolean>{
 setup();
 if(Platform.OS==='android')await GoogleSignin.hasPlayServices({showPlayServicesUpdateDialog:true});
 const res=await GoogleSignin.signIn();
 if(!isSuccessResponse(res))return false;
 if(!res.data.idToken)throw new Error('O Google não retornou um token válido.');
 await signInWithCredential(auth(),GoogleAuthProvider.credential(res.data.idToken));
 return true;
}
export function signInWithGoogle():Promise<boolean>{
 if(pending)return pending;
 pending=signIn().finally(()=>{pending=null;});
 return pending;
}
export async function signOut(){
 // A sessão Firebase é a fonte de autorização. Não manter sessão aberta se o Google falhar.
 await fbSignOut(auth());
 try{setup();await GoogleSignin.signOut();}catch{/* Conta Google já desconectada. */}
}
