const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => { mockStore.set(k, v); },
  deleteItemAsync: async (k: string) => { mockStore.delete(k); },
}));
jest.mock('expo-crypto', () => {
  const { createHash, randomUUID } = require('crypto');
  return { CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, randomUUID, digestStringAsync: async (_: string, d: string) => createHash('sha256').update(d).digest('hex') };
});
import { checkPin, clearPin, hasPin, setPin } from '@/lib/pinLock';
import { loadSettings, setSetting, TEXT_SCALE } from '@/lib/settings';

test('PIN guarda só hash, confere e apaga', async () => {
  expect(await hasPin()).toBe(false);
  await expect(setPin('12a4')).rejects.toThrow();
  await setPin('4821');
  expect([...mockStore.values()].join()).not.toContain('4821');
  expect(await checkPin('4821')).toBe(true);
  expect(await checkPin('0000')).toBe(false);
  await clearPin();
  expect(await hasPin()).toBe(false);
});

test('tamanho do texto é salvo no aparelho', async () => {
  expect((await loadSettings()).textSize).toBe('medium');
  await setSetting('textSize', 'large');
  expect((await loadSettings()).textSize).toBe('large');
  expect(TEXT_SCALE.large).toBeGreaterThan(TEXT_SCALE.medium);
});
