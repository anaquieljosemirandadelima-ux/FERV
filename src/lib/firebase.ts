import { getApp, getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import { connectAuthEmulator, getAuth, initializeAuth, signInWithEmailAndPassword, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// As chaves vêm do .env (EXPO_PUBLIC_*). Sem elas o app mostra a tela "Firebase não configurado"
// em vez de fingir que o login funciona.
const config: FirebaseOptions = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

// Só em desenvolvimento e só com a variável ligada: usa os emuladores locais do Firebase para a conferência visual (QA).
// Nunca vale no APK de release (__DEV__ é falso).
export const emulatorMode = __DEV__ && process.env.EXPO_PUBLIC_FERV_EMULATORS === '1';

export const firebaseConfigured = Boolean(config.apiKey && config.projectId && config.appId);

let _auth: Auth | null = null;
let _db: Firestore | null = null;

function app() {
  if (!firebaseConfigured) throw new Error('Firebase não configurado. Preencha o arquivo .env (veja .env.example).');
  return getApps().length ? getApp() : initializeApp(config);
}

export function auth(): Auth {
  if (_auth) return _auth;
  const a = app();
  if (Platform.OS === 'web') {
    _auth = getAuth(a);
    if (emulatorMode) {
      connectAuthEmulator(_auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      const a2 = _auth;
      (globalThis as { __fervQA?: unknown }).__fervQA = { signIn: (email: string) => signInWithEmailAndPassword(a2, email, 'qa-ferv-123') };
    }
  } else {
    // getReactNativePersistence só existe no bundle React Native do firebase/auth.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getReactNativePersistence } = require('firebase/auth') as { getReactNativePersistence: (s: unknown) => never };
    _auth = initializeAuth(a, { persistence: getReactNativePersistence(AsyncStorage) });
  }
  return _auth;
}

export function db(): Firestore {
  if (_db) return _db;
  _db = getFirestore(app());
  if (emulatorMode) connectFirestoreEmulator(_db, '127.0.0.1', 8080);
  return _db;
}
