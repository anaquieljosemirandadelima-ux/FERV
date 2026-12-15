import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

// Preferências locais deste aparelho (não saem do celular).
export type Settings = { textSize: 'small' | 'medium' | 'large' };
export const DEFAULT_SETTINGS: Settings = { textSize: 'medium' };
const KEY = 'ferv.settings.v1';
let cache: Settings | null = null;
const subs = new Set<(s: Settings) => void>();

export async function loadSettings(): Promise<Settings> {
  if (cache) return cache;
  try { const raw = await AsyncStorage.getItem(KEY); cache = { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) }; } catch { cache = { ...DEFAULT_SETTINGS }; }
  return cache!;
}
export async function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  const next = { ...(await loadSettings()), [key]: value };
  cache = next; subs.forEach((f) => f(next));
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
}
export function useSettings(): Settings {
  const [s, setS] = useState<Settings>(cache ?? DEFAULT_SETTINGS);
  useEffect(() => { let live = true; void loadSettings().then((v) => { if (live) setS(v); }); subs.add(setS); return () => { live = false; subs.delete(setS); }; }, []);
  return s;
}
export const TEXT_SCALE = { small: 0.9, medium: 1, large: 1.15 } as const;
