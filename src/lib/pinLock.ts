import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

// PIN de 4 dígitos guardado só como hash com sal no armazenamento seguro do aparelho.
const KEY = 'ferv.pin.v1';
export const pinSupported = () => Platform.OS !== 'web';
async function digest(pin: string, salt: string) { return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, salt + ':' + pin); }
export async function hasPin(): Promise<boolean> { if (!pinSupported()) return false; return !!(await SecureStore.getItemAsync(KEY)); }
export async function setPin(pin: string) {
  if (!/^\d{4}$/.test(pin)) throw new Error('O PIN precisa ter 4 números.');
  const salt = Crypto.randomUUID();
  await SecureStore.setItemAsync(KEY, salt + '.' + (await digest(pin, salt)));
}
export async function checkPin(pin: string): Promise<boolean> {
  const raw = await SecureStore.getItemAsync(KEY); if (!raw) return true;
  const [salt, hash] = raw.split('.'); return (await digest(pin, salt)) === hash;
}
export async function clearPin() { if (pinSupported()) await SecureStore.deleteItemAsync(KEY); }
