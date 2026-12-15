import { useEffect, useState } from 'react';
import { chatRuntime } from './chatV3Session';
import type { LocalChatMessage } from './chatV3Core';

// Última mensagem de cada conversa, lida do armazenamento local cifrado. Fica só na memória.
export type Preview = { text: string; at: number; mine: boolean; failed: boolean };
const cache = new Map<string, Preview>();

export function describe(m: LocalChatMessage, uid: string): Preview {
  const mime = m.media?.mime ?? '';
  const text = m.once ? (m.opened ? 'Foto aberta' : 'Foto · visualização única') : m.media ? (mime.startsWith('image/') ? 'Foto' : mime.startsWith('audio/') ? 'Mensagem de voz' : mime.startsWith('video/') ? 'Vídeo' : 'Arquivo') : m.text;
  return { text: text.replace(/\s+/g, ' ').trim(), at: m.createdAt, mine: m.from === uid, failed: !!m.error };
}

export function usePreviews(uid: string | undefined, ids: string[], tick: number) {
  const [map, setMap] = useState<Record<string, Preview>>(() => Object.fromEntries(ids.filter((i) => cache.has(i)).map((i) => [i, cache.get(i)!])));
  const key = ids.join('|');
  useEffect(() => {
    if (!uid || !ids.length) return;
    let alive = true;
    (async () => {
      try {
        const rt = await chatRuntime(uid);
        for (const id of ids) {
          if (!alive) return;
          const rows = (await rt.historyPage(id, 1).catch(() => ({ rows: [] as LocalChatMessage[], more: false }))).rows;
          const last = rows[rows.length - 1];
          if (!last) continue;
          const p = describe(last, uid);
          cache.set(id, p);
          if (alive) setMap((m) => ({ ...m, [id]: p }));
        }
      } catch { /* sem prévia: mantém o texto padrão */ }
    })();
    return () => { alive = false; };
  }, [uid, key, tick]);
  return map;
}
