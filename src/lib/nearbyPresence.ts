import { doc, getDocFromServer, type Timestamp } from 'firebase/firestore';
import { db } from './firebase';
import { serverNow } from './serverClock';

// Bolinha "online" no Perto. Lê só presence/{uid} (visível, online, horário) de quem já veio na busca do Perto;
// as regras liberam essa leitura apenas quando as duas contas estão na descoberta nas últimas 24 h (ou são contatos).
export const NEARBY_ONLINE_MS = 60000;
export type NearbySeen = { online: boolean; lastSeen: number | null };

export function presenceFrom(d: { visible?: unknown; online?: unknown; activeAt?: unknown } | undefined, now: number): NearbySeen {
  const t = (d?.activeAt as Timestamp | undefined)?.toMillis?.();
  if (!d || d.visible !== true || typeof t !== 'number') return { online: false, lastSeen: null };
  return { online: d.online !== false && now - t < NEARBY_ONLINE_MS && t <= now + 60000, lastSeen: t };
}

export async function loadNearbyPresence(uids: string[]): Promise<Record<string, NearbySeen>> {
  const out: Record<string, NearbySeen> = {};
  for (let i = 0; i < uids.length; i += 20) {
    await Promise.all(uids.slice(i, i + 20).map(async (uid) => {
      try { const s = await getDocFromServer(doc(db(), 'presence', uid)); out[uid] = presenceFrom(s.data(), serverNow()); }
      catch { out[uid] = { online: false, lastSeen: null }; }
    }));
  }
  return out;
}
