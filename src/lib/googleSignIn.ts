import { GoogleAuthProvider, signInWithCredential, signOut as fbSignOut } from 'firebase/auth';
import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
import { auth } from './firebase';

// Android e iOS: Google Sign-In nativo e depois credencial no Firebase.
// Precisa de uma versão de desenvolvimento (não funciona no Expo Go).
let configured = false;
function setup() {
  if (configured) return;
  GoogleSignin.configure({ webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID });
  configured = true;
}

/** Devolve false se a pessoa cancelou. Lança erro em qualquer outra falha. */
export async function signInWithGoogle(): Promise<boolean> {
  setup();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const res = await GoogleSignin.signIn();
  if (!isSuccessResponse(res)) return false;
  const idToken = res.data.idToken;
  if (!idToken) throw new Error('O Google não devolveu o token de acesso. Confira o webClientId no .env.');
  await signInWithCredential(auth(), GoogleAuthProvider.credential(idToken));
  return true;
}

export async function signOut() {
  setup();
  try { await GoogleSignin.signOut(); } catch { /* sessão do Google já encerrada */ }
  await fbSignOut(auth());
}
