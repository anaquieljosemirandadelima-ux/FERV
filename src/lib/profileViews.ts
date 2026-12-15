import { collection, doc, limit, onSnapshot, query, serverTimestamp, setDoc, type Timestamp } from 'firebase/firestore';
import { db } from './firebase';
import { serverNow } from './serverClock';

// "Quem viu seu perfil": users/{dono}/profileViews/{visitante}_{dia UTC}. As regras só aceitam o ID do próprio
// visitante e o dia da hora do servidor, então ninguém registra visita em nome de outra pessoa.
export const VIEW_DAYS = 7;
const DAY = 86400000;
export const utcDay = (ms: number) => Math.floor(ms / DAY);
export const viewId = (viewer: string, ms: number) => viewer + '_' + utcDay(ms);

export type ProfileView = { id: string; viewer: string; at: number };

const recorded = new Set<string>();
/** Registra a visita uma vez por dia por perfil. Falha silenciosa: não pode atrapalhar a tela do perfil. */
export async function recordView(viewer: string, owner: string) {
  if (!viewer || !owner || viewer === owner) return;
  const now = serverNow(), key = owner + '/' + viewId(viewer, now);
  if (recorded.has(key)) return;
  recorded.add(key);
  try { await setDoc(doc(db(), 'users', owner, 'profileViews', viewId(viewer, now)), { viewer, at: serverTimestamp() }); }
  catch {
    recorded.delete(key);
    // Perto da meia-noite UTC o relógio local pode cair no dia vizinho; tenta o outro dia uma vez.
    const alt = viewId(viewer, now + (now % DAY < DAY / 2 ? -DAY / 2 : DAY / 2));
    if (alt !== viewId(viewer, now)) await setDoc(doc(db(), 'users', owner, 'profileViews', alt), { viewer, at: serverTimestamp() }).catch(() => {});
  }
}

export function watchViews(owner: string, onData: (rows: ProfileView[]) => void, onError: (e: Error) => void) {
  return onSnapshot(query(collection(db(), 'users', owner, 'profileViews'), limit(200)), { includeMetadataChanges: true }, (s) => {
    if (s.metadata.fromCache) return;
    onData(s.docs.map((d) => ({ id: d.id, viewer: String(d.data().viewer ?? ''), at: (d.data().at as Timestamp | undefined)?.toMillis?.() ?? 0 })));
  }, onError);
}

const WEEK = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
export type ViewSummary = { total: number; bars: { label: string; count: number; today: boolean }[]; recent: ProfileView[] };
/** Últimos 7 dias (hoje incluso, pelo calendário local), barras por dia e lista por visitante (mais recente). */
export function summarizeViews(rows: ProfileView[], blocked: readonly string[] = [], now = Date.now()): ViewSummary {
  const start = new Date(now); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - (VIEW_DAYS - 1));
  const from = start.getTime(), excluded = new Set(blocked);
  const valid = rows.filter((r) => r.viewer && !excluded.has(r.viewer) && r.at >= from && r.at <= now + 60000);
  const bars = Array.from({ length: VIEW_DAYS }, (_, i) => {
    const d = new Date(from); d.setDate(d.getDate() + i);
    const a = d.getTime(), e = new Date(d); e.setDate(e.getDate() + 1);
    return { label: i === VIEW_DAYS - 1 ? 'Hoje' : WEEK[d.getDay()], count: valid.filter((r) => r.at >= a && r.at < e.getTime()).length, today: i === VIEW_DAYS - 1 };
  });
  const latest = new Map<string, ProfileView>();
  for (const r of valid) { const old = latest.get(r.viewer); if (!old || r.at > old.at) latest.set(r.viewer, r); }
  return { total: valid.length, bars, recent: [...latest.values()].sort((a, b) => b.at - a.at || a.viewer.localeCompare(b.viewer)) };
}

/** "há 5 min", "há 2 h", "ontem", "há 3 dias". */
export function agoText(at: number, now = Date.now()) {
  const m = Math.max(0, Math.floor((now - at) / 60000));
  if (m < 1) return 'agora';
  if (m < 60) return 'há ' + m + ' min';
  const h = Math.floor(m / 60);
  if (h < 24) return 'há ' + h + ' h';
  const d = Math.floor(h / 24);
  return d === 1 ? 'ontem' : 'há ' + d + ' dias';
}
