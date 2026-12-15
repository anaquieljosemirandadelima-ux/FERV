import { deleteDoc, doc, getDoc, getDocFromServer, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { PHOTO_SLOTS, type PhotoSlot, type PublicProfile } from './profile';
import { isJpegDataUri, shrinkToDataUri, THUMB_MAX_CHARS, THUMB_STEPS } from './imageData';

// Galeria do perfil: até 6 fotos em profiles/{uid}/photos/{p1..p6}. A ordem fica em profiles/{uid}.photos.
// Foto do Google (photoURL) continua sendo a principal quando existe; a galeria completa o perfil.
export const MAX_PHOTOS = 6;

/** Item da grade de edição: foto do Google, foto já salva ou foto nova (ainda só no aparelho). */
export type GalleryItem = { kind: 'google'; uri: string } | { kind: 'saved'; slot: PhotoSlot; uri?: string } | { kind: 'new'; data: string; thumb: string };

export function initialGallery(p: Pick<PublicProfile, 'photoURL' | 'photos'>): GalleryItem[] {
  const items: GalleryItem[] = [];
  if (p.photoURL) items.push({ kind: 'google', uri: p.photoURL });
  for (const slot of p.photos ?? []) if ((PHOTO_SLOTS as readonly string[]).includes(slot)) items.push({ kind: 'saved', slot });
  return items.slice(0, MAX_PHOTOS);
}

export type GalleryPlan = {
  photos: PhotoSlot[];
  photoURL: string | null;
  writes: { slot: PhotoSlot; data: string }[];
  deletes: PhotoSlot[];
  /** Miniatura para o card: nova (string), apagar (null) ou manter (undefined). */
  thumb: string | null | undefined;
  /** Precisa gerar miniatura a partir de uma foto salva (a 1ª da galeria mudou). */
  thumbFromSlot: PhotoSlot | null;
  /** Entrou foto nova, mudou a foto do Google ou a miniatura do card vai ser refeita: o selo verificado cai (regra do Firestore). */
  dropsBadge: boolean;
  changed: boolean;
};

/** Calcula o que gravar a partir da grade editada. Função pura (testada no jest). */
export function planGallery(before: Pick<PublicProfile, 'photoURL' | 'photos'>, items: GalleryItem[]): GalleryPlan {
  if (items.length > MAX_PHOTOS) throw new Error('No máximo ' + MAX_PHOTOS + ' fotos.');
  const google = items.find((i): i is Extract<GalleryItem, { kind: 'google' }> => i.kind === 'google');
  const photoURL = google ? google.uri : null;
  const kept = new Set(items.flatMap((i) => (i.kind === 'saved' ? [i.slot] : [])));
  const free = PHOTO_SLOTS.filter((s) => !kept.has(s));
  const writes: { slot: PhotoSlot; data: string }[] = [], photos: PhotoSlot[] = [];
  let firstNewThumb: string | null = null;
  for (const item of items) {
    if (item.kind === 'saved') photos.push(item.slot);
    else if (item.kind === 'new') {
      if (!isJpegDataUri(item.data)) throw new Error('Foto inválida ou maior que o limite.');
      const slot = free.shift();
      if (!slot) throw new Error('No máximo ' + MAX_PHOTOS + ' fotos.');
      writes.push({ slot, data: item.data }); photos.push(slot);
      if (!photos.slice(0, -1).length && item.thumb) firstNewThumb = item.thumb;
    }
  }
  const old = before.photos ?? [];
  const deletes = old.filter((s) => !photos.includes(s));
  const firstChanged = photos[0] !== old[0] || writes.some((w) => w.slot === photos[0]);
  let thumb: string | null | undefined, thumbFromSlot: PhotoSlot | null = null;
  if (!photos.length) thumb = old.length ? null : undefined;
  else if (firstChanged) { if (firstNewThumb) thumb = firstNewThumb; else thumbFromSlot = photos[0]; }
  const added = photos.some((s) => !old.includes(s)) || writes.length > 0;
  // Miniatura nova (mesmo gerada de foto já salva) também derruba: é ela que aparece no card do Perto/Status.
  const dropsBadge = added || photoURL !== (before.photoURL ?? null) || typeof thumb === 'string' || thumbFromSlot !== null;
  const changed = dropsBadge || deletes.length > 0 || photos.join(',') !== old.join(',');
  return { photos, photoURL, writes, deletes, thumb, thumbFromSlot, dropsBadge, changed };
}

const photoRef = (uid: string, slot: PhotoSlot) => doc(db(), 'profiles', uid, 'photos', slot);
const cache = new Map<string, string>();

export async function loadPhoto(uid: string, slot: PhotoSlot): Promise<string | null> {
  const key = uid + '/' + slot, hit = cache.get(key);
  if (hit) return hit;
  try {
    const s = await getDoc(photoRef(uid, slot)), data = s.data()?.data;
    if (!isJpegDataUri(data)) return null;
    cache.set(key, data); if (cache.size > 60) cache.delete(cache.keys().next().value!);
    return data;
  } catch (e) { if ((e as { code?: string }).code === 'permission-denied') return null; throw e; }
}

/** Grava galeria, ordem, miniatura e (se preciso) retira o selo, tudo num lote só.
 *  Pedido de verificação pendente é cancelado no mesmo lote: ele guardou as fotos antigas e não poderia mais ser aprovado. */
export async function saveGallery(uid: string, before: Pick<PublicProfile, 'photoURL' | 'photos'>, items: GalleryItem[]) {
  const plan = planGallery(before, items);
  if (!plan.changed) return plan;
  let thumb = plan.thumb;
  if (plan.thumbFromSlot) {
    const data = await loadPhoto(uid, plan.thumbFromSlot);
    thumb = data ? await shrinkToDataUri(data, 4000, 4000, THUMB_STEPS, THUMB_MAX_CHARS) : null;
  }
  const request = doc(db(), 'verificationRequests', uid);
  const pending = await getDocFromServer(request).then((s) => s.data()?.status === 'pending', () => false);
  const batch = writeBatch(db());
  if (pending) batch.delete(request);
  batch.update(doc(db(), 'profiles', uid), {
    photos: plan.photos, photoURL: plan.photoURL, updatedAt: serverTimestamp(),
    ...(thumb !== undefined ? { photoThumb: thumb } : {}), ...(plan.dropsBadge ? { verified: false } : {}),
  });
  for (const w of plan.writes) batch.set(photoRef(uid, w.slot), { data: w.data, updatedAt: serverTimestamp() });
  for (const slot of plan.deletes) batch.delete(photoRef(uid, slot));
  await batch.commit();
  for (const w of plan.writes) cache.set(uid + '/' + w.slot, w.data);
  for (const slot of plan.deletes) cache.delete(uid + '/' + slot);
  return { ...plan, thumb };
}

/** Limpeza de foto órfã (fora da lista): usada só pelo dono. */
export const removePhoto = (uid: string, slot: PhotoSlot) => deleteDoc(photoRef(uid, slot));
