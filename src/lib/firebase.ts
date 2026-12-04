import { getApp, getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, initializeAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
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
  return _db;
}
