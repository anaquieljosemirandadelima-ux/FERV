import { collection, doc, getDocs, limit, onSnapshot, query, serverTimestamp, where, writeBatch, deleteDoc, Timestamp } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { db } from './firebase';
import { isJpegDataUri } from './imageData';
import { serverNow } from './serverClock';

// Status 24 h: statuses/{uid} (índice só com a hora da última publicação) + statuses/{uid}/statusItems/{s1..s10}.
// Só contatos aceitos leem (regras). Cada pessoa tem no máximo 10 posições: publicar a 11ª reaproveita a mais antiga.
// Mídia: foto JPEG de até ~510 KB dentro do documento (sem Firebase Storage). Vídeo não é suportado.
export const STATUS_MS = 24 * 60 * 60 * 1000;
export const STATUS_SLOTS = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10'] as const;
export const STATUS_COLORS = ['#FACC15', '#EC4899', '#8B5CF6', '#F97316', '#111827'] as const;
export const STATUS_TEXT_MAX = 200;
export type StatusSlot = typeof STATUS_SLOTS[number];
export type StatusItem = { slot: StatusSlot; kind: 'image' | 'text'; image: string | null; text: string; color: string; createdAt: number };

const ms = (t: unknown) => (t as Timestamp | undefined)?.toMillis?.() ?? 0;
export const isLive = (createdAt: number, now = Date.now()) => createdAt > 0 && now - createdAt < STATUS_MS && createdAt <= now + 60000;

/** Posição livre, ou a da publicação mais antiga. */
export function pickSlot(items: Pick<StatusItem, 'slot' | 'createdAt'>[], now = Date.now()): StatusSlot {
  const used = new Map(items.map((i) => [i.slot, i.createdAt]));
  const free = STATUS_SLOTS.find((s) => !used.has(s) || !isLive(used.get(s)!, now));
  if (free) return free;
  return [...STATUS_SLOTS].sort((a, b) => used.get(a)! - used.get(b)!)[0];
}
/** Itens válidos (dentro de 24 h), do mais antigo ao mais novo, como no visualizador. */
export function liveItems(items: StatusItem[], now = Date.now()) {
  return items.filter((i) => isLive(i.createdAt, now)).sort((a, b) => a.createdAt - b.createdAt);
}
export function validateStatus(kind: 'image' | 'text', image: string | null, text: string, color: string): string | null {
  if (!(STATUS_COLORS as readonly string[]).includes(color)) return 'Cor inválida.';
  if (text.length > STATUS_TEXT_MAX) return 'Texto com no máximo ' + STATUS_TEXT_MAX + ' letras.';
  if (kind === 'image' && !isJpegDataUri(image)) return 'Foto inválida ou maior que o limite.';
  if (kind === 'text' && (image !== null || !text.trim())) return 'Escreva alguma coisa.';
  return null;
}

function parse(slot: string, d: Record<string, unknown>): StatusItem | null {
  if (!(STATUS_SLOTS as readonly string[]).includes(slot)) return null;
  const kind = d.kind === 'image' ? 'image' : d.kind === 'text' ? 'text' : null;
  if (!kind) return null;
  return { slot: slot as StatusSlot, kind, image: kind === 'image' && isJpegDataUri(d.image) ? d.image : null, text: String(d.text ?? ''), color: String(d.color ?? STATUS_COLORS[0]), createdAt: ms(d.createdAt) };
}

/** Início da janela de 24 h para a consulta. As regras exigem o filtro (createdAt > hora do servidor - 24 h);
 *  5 min de folga cobrem relógio do celular atrasado (o item some 5 min antes do fim, nunca depois). */
export const STATUS_SKEW_MS = 5 * 60 * 1000;
export const statusSince = (now: number) => now - STATUS_MS + STATUS_SKEW_MS;

export async function loadStatusItems(owner: string): Promise<StatusItem[]> {
  const s = await getDocs(query(collection(db(), 'statuses', owner, 'statusItems'), where('createdAt', '>', Timestamp.fromMillis(statusSince(serverNow()))), limit(10)));
  return s.docs.map((d) => parse(d.id, d.data())).filter((x): x is StatusItem => !!x);
}

export async function postStatus(owner: string, kind: 'image' | 'text', image: string | null, text: string, color: string) {
  const err = validateStatus(kind, image, text, color);
  if (err) throw new Error(err);
  const slot = pickSlot(await loadStatusItems(owner));
  const batch = writeBatch(db());
  batch.set(doc(db(), 'statuses', owner), { updatedAt: serverTimestamp() });
  batch.set(doc(db(), 'statuses', owner, 'statusItems', slot), { kind, image: kind === 'image' ? image : null, text: text.trim(), color, createdAt: serverTimestamp() });
  await batch.commit();
}
export const removeStatus = (owner: string, slot: StatusSlot) => deleteDoc(doc(db(), 'statuses', owner, 'statusItems', slot));

/** Hora da última publicação de cada pessoa (índice pequeno). Sem acesso = sem status. */
export function watchStatusIndex(uids: string[], onData: (latest: Record<string, number>) => void) {
  const latest: Record<string, number> = {};
  const stops = uids.map((uid) => onSnapshot(doc(db(), 'statuses', uid), { includeMetadataChanges: true }, (s) => {
    if (s.metadata.fromCache) return;
    const t = ms(s.data()?.updatedAt);
    if (t) latest[uid] = t; else delete latest[uid];
    onData({ ...latest });
  }, () => { delete latest[uid]; onData({ ...latest }); }));
  return () => stops.forEach((s) => s());
}

// "Silenciar status" fica só neste aparelho.
const muteKey = (uid: string) => 'ferv.statusMuted.' + uid;
export async function mutedStatuses(uid: string): Promise<string[]> {
  try { const v = JSON.parse((await AsyncStorage.getItem(muteKey(uid))) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}
export async function setStatusMuted(uid: string, other: string, muted: boolean) {
  const list = new Set(await mutedStatuses(uid));
  if (muted) list.add(other); else list.delete(other);
  await AsyncStorage.setItem(muteKey(uid), JSON.stringify([...list].slice(-200)));
}
