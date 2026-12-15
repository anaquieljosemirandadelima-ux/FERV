import { chatV3Url } from './chatV3Enabled';
import { diag } from './diagLog';

// Hora do servidor: o Online e o "visto por último" não podem depender do relógio do celular,
// que pode estar adiantado ou atrasado. Também acorda o servidor gratuito antes da 1ª mensagem.
let offset = 0, synced = false, inflight: Promise<void> | null = null, lastWarm = 0;

export const serverNow = () => Date.now() + offset;
export const clockSynced = () => synced;

/** Ajusta a diferença de relógio usando o meio da ida e volta. */
export function applyServerTime(serverMs: number, sentAt: number, gotAt: number) {
  if (!Number.isFinite(serverMs) || serverMs <= 0) return;
  offset = serverMs - (sentAt + gotAt) / 2; synced = true;
  diag('clock.offsetSec', true, undefined, Math.round(offset / 1000));
}

/** Acorda o servidor e sincroniza o relógio. No máximo uma chamada a cada 2 min (a não ser com force). */
export function warmServer(force = false, fetcher: typeof fetch = fetch): Promise<void> {
  if (!chatV3Url.startsWith('https://')) return Promise.resolve();
  if (inflight) return inflight;
  if (!force && Date.now() - lastWarm < 120000) return Promise.resolve();
  lastWarm = Date.now();
  const sentAt = Date.now();
  inflight = (async () => {
    try {
      const r = await fetcher(chatV3Url.replace(/\/$/, '') + '/warm', { method: 'GET' });
      const gotAt = Date.now();
      const body = await r.json().catch(() => null) as { now?: unknown } | null;
      diag('server.warm', r.ok !== false, gotAt - sentAt, r.status);
      if (typeof body?.now === 'number') applyServerTime(body.now, sentAt, gotAt);
      else { const d = Date.parse(r.headers?.get?.('date') ?? ''); if (Number.isFinite(d)) applyServerTime(d + 500, sentAt, gotAt); }
    } catch { diag('server.warm', false, Date.now() - sentAt, 'rede'); lastWarm = 0; }
    finally { inflight = null; }
  })();
  return inflight;
}
