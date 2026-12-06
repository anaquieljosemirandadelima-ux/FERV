import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, firebaseConfigured } from '@/lib/firebase';
import { loadProfile, type PublicProfile } from '@/lib/profile';
import { friendlyError } from '@/lib/errors';

export type AuthStatus = 'unconfigured' | 'loading' | 'signedOut' | 'needsSignup' | 'ready' | 'error';

type Ctx = {
  status: AuthStatus;
  user: User | null;
  profile: PublicProfile | null;
  error: string | null;
  setProfile: (p: PublicProfile) => void;
  reload: () => Promise<void>;
};

const AuthCtx = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(firebaseConfigured ? 'loading' : 'unconfigured');
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfileState] = useState<PublicProfile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const generation = useRef(0);
  const resolve = useCallback(async (u: User | null) => {
    const current = ++generation.current;
    setUser(u);
    setProfileState(null);
    setError(null);
    if (!u) {
      setProfileState(null);
      setStatus('signedOut');
      return;
    }
    setStatus('loading');
    try {
      const p = await loadProfile(u.uid);
      if (current !== generation.current || auth().currentUser?.uid !== u.uid) return;
      setProfileState(p);
      setStatus(p ? 'ready' : 'needsSignup');
    } catch (e) {
      if (current !== generation.current) return;
      setError(friendlyError(e));
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    if (!firebaseConfigured) return;
    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = onAuthStateChanged(auth(), (u) => { void resolve(u); }, (e) => {
        ++generation.current;
        setError(friendlyError(e));
        setStatus('error');
      });
    } catch (e) {
      setError(friendlyError(e));
      setStatus('error');
    }
    return () => { ++generation.current; unsubscribe?.(); };
  }, [resolve]);

  const value = useMemo<Ctx>(() => ({
    status, user, profile, error,
    setProfile: (p) => {
      if(!user || auth().currentUser?.uid!==user.uid)return;
      setProfileState(p); setStatus('ready');
    },
    reload: async () => {
      try { if(!firebaseConfigured){setStatus('unconfigured');return;} await auth().authStateReady(); await resolve(auth().currentUser); }
      catch (e) { setError(friendlyError(e)); setStatus('error'); }
    },
  }), [status, user, profile, error, resolve]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const v = useContext(AuthCtx);
  if (!v) throw new Error('useAuth fora do AuthProvider');
  return v;
}
