import { doc, getDocFromServer, type Timestamp } from 'firebase/firestore';
import { db } from './firebase';
import { serverNow } from './serverClock';

// Online / visto por último.
// - Quem está no Perto: o servidor devolve junto com cada resultado da busca (ele já conferiu distância,
//   bloqueio, conta restrita e a preferência de presença). As regras não liberam presence/{uid} para isso.
// - Contato aceito: lê presence/{uid} direto (as regras liberam só para contatos).
export const NEARBY_ONLINE_MS = 60000;
export type NearbySeen = { online: boolean; lastSeen: number | null };
export const NO_SEEN: NearbySeen = { online: false, lastSeen: null };

export function presenceFrom(d: { visible?: unknown; online?: unknown; activeAt?: unknown } | undefined, now: number): NearbySeen {
  const t = (d?.activeAt as Timestamp | undefined)?.toMillis?.();
  if (!d || d.visible !== true || typeof t !== 'number') return NO_SEEN;
  return { online: d.online !== false && now - t < NEARBY_ONLINE_MS && t <= now + 60000, lastSeen: t };
}

/** Campos online/lastSeen de um resultado da busca do Perto. undefined = resposta inválida. */
export function seenFromSearch(item: { online?: unknown; lastSeen?: unknown }): NearbySeen | undefined {
  if (item.lastSeen === undefined) return item.online === undefined ? NO_SEEN : undefined;
  if (typeof item.lastSeen !== 'number' || !Number.isSafeInteger(item.lastSeen) || item.lastSeen <= 0 || typeof item.online !== 'boolean') return undefined;
  return { online: item.online, lastSeen: item.lastSeen };
}

/** Presença de um contato aceito. null quando as regras não liberam (não é contato) ou a leitura falhou. */
export async function loadContactPresence(uid: string): Promise<NearbySeen | null> {
  try { const s = await getDocFromServer(doc(db(), 'presence', uid)); return presenceFrom(s.data(), serverNow()); }
  catch { return null; }
}
