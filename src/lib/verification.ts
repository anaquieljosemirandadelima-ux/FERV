import { collection, doc, getDocFromServer, getDocs, limit, onSnapshot, query, serverTimestamp, setDoc, where, writeBatch, type Timestamp } from 'firebase/firestore';
import { db } from './firebase';
import { isJpegDataUri } from './imageData';
import { PHOTO_SLOTS, type PhotoSlot } from './profile';

// Verificação por selfie: o pedido vai para verificationRequests/{uid} e fica na fila da tela Moderação.
// Não há comparação facial automática: um moderador humano compara a selfie com as fotos do perfil.
// O selo (profiles/{uid}.verified) só pode ser ligado por conta com a claim fervModerator (regras).
export type VerificationState = 'none' | 'pending' | 'approved' | 'rejected';
/** Fotos do perfil no momento do envio da selfie. As regras só ligam o selo se o perfil ainda tiver exatamente estes valores. */
export type VerificationPhotos = { photos: PhotoSlot[]; photoURL: string | null; photoThumb: string | null };
/** stamp: createdAt original, reenviado na decisão para garantir que é o mesmo pedido que o moderador viu.
 *  legacy: pedido de versão antiga sem as fotos gravadas; só pode ser recusado (a pessoa reenvia). */
export type PendingVerification = VerificationPhotos & { uid: string; selfie: string; createdAt: number; stamp: Timestamp | null; legacy: boolean };

export function photosOf(p: Record<string, unknown> | undefined): VerificationPhotos {
  const photos = Array.isArray(p?.photos) ? (p!.photos as unknown[]).filter((s): s is PhotoSlot => (PHOTO_SLOTS as readonly unknown[]).includes(s)) : [];
  return { photos, photoURL: typeof p?.photoURL === 'string' ? p.photoURL : null, photoThumb: typeof p?.photoThumb === 'string' ? p.photoThumb : null };
}

export function watchMyVerification(uid: string, onData: (s: VerificationState) => void, onError: (e: Error) => void) {
  return onSnapshot(doc(db(), 'verificationRequests', uid), { includeMetadataChanges: true }, (s) => {
    if (s.metadata.fromCache) return;
    const status = s.data()?.status;
    onData(status === 'pending' || status === 'approved' || status === 'rejected' ? status : 'none');
  }, onError);
}

export async function requestVerification(uid: string, selfie: string) {
  if (!isJpegDataUri(selfie)) throw new Error('Selfie inválida ou maior que o limite.');
  // Lê o perfil do servidor e grava no pedido as fotos que a moderação vai comparar.
  const profile = await getDocFromServer(doc(db(), 'profiles', uid));
  await setDoc(doc(db(), 'verificationRequests', uid), { selfie, status: 'pending', createdAt: serverTimestamp(), ...photosOf(profile.data()) });
}

export async function listPendingVerifications(): Promise<PendingVerification[]> {
  const s = await getDocs(query(collection(db(), 'verificationRequests'), where('status', '==', 'pending'), limit(20)));
  return s.docs.flatMap((d) => {
    const v = d.data();
    const stamp = (v.createdAt as Timestamp | undefined)?.toMillis ? v.createdAt as Timestamp : null;
    const legacy = !Array.isArray(v.photos) || !('photoURL' in v) || !('photoThumb' in v);
    return isJpegDataUri(v.selfie) ? [{ uid: d.id, selfie: v.selfie, createdAt: stamp?.toMillis() ?? 0, stamp, legacy, ...photosOf(v) }] : [];
  }).sort((a, b) => a.createdAt - b.createdAt);
}

/** Decisão do moderador. A selfie é apagada em qualquer decisão; aprovar liga o selo no mesmo lote.
 *  Aprovar reenvia createdAt e as fotos do pedido que estava na tela: se o pedido foi trocado ou o perfil
 *  mudou de foto depois do envio, as regras recusam e o selo não liga. */
export async function decideVerification(moderator: string, row: PendingVerification, approve: boolean) {
  const uid = row.uid;
  if (moderator === uid) throw new Error('Você não pode decidir o próprio pedido.');
  if (approve && (row.legacy || !row.stamp)) throw new Error('Pedido antigo, sem as fotos gravadas. Recuse para a pessoa enviar de novo.');
  const batch = writeBatch(db());
  batch.update(doc(db(), 'verificationRequests', uid), { status: approve ? 'approved' : 'rejected', selfie: null, reviewedBy: moderator, reviewedAt: serverTimestamp(),
    ...(approve ? { createdAt: row.stamp, photos: row.photos, photoURL: row.photoURL, photoThumb: row.photoThumb } : {}) });
  if (approve) batch.update(doc(db(), 'profiles', uid), { verified: true });
  await batch.commit();
}
