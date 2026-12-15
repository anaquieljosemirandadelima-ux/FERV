import { collection, doc, getDocs, limit, onSnapshot, query, serverTimestamp, setDoc, where, writeBatch, type Timestamp } from 'firebase/firestore';
import { db } from './firebase';
import { isJpegDataUri } from './imageData';

// Verificação por selfie: o pedido vai para verificationRequests/{uid} e fica na fila da tela Moderação.
// Não há comparação facial automática: um moderador humano compara a selfie com as fotos do perfil.
// O selo (profiles/{uid}.verified) só pode ser ligado por conta com a claim fervModerator (regras).
export type VerificationState = 'none' | 'pending' | 'approved' | 'rejected';
export type PendingVerification = { uid: string; selfie: string; createdAt: number };

export function watchMyVerification(uid: string, onData: (s: VerificationState) => void, onError: (e: Error) => void) {
  return onSnapshot(doc(db(), 'verificationRequests', uid), { includeMetadataChanges: true }, (s) => {
    if (s.metadata.fromCache) return;
    const status = s.data()?.status;
    onData(status === 'pending' || status === 'approved' || status === 'rejected' ? status : 'none');
  }, onError);
}

export async function requestVerification(uid: string, selfie: string) {
  if (!isJpegDataUri(selfie)) throw new Error('Selfie inválida ou maior que o limite.');
  await setDoc(doc(db(), 'verificationRequests', uid), { selfie, status: 'pending', createdAt: serverTimestamp() });
}

export async function listPendingVerifications(): Promise<PendingVerification[]> {
  const s = await getDocs(query(collection(db(), 'verificationRequests'), where('status', '==', 'pending'), limit(20)));
  return s.docs.flatMap((d) => {
    const v = d.data();
    return isJpegDataUri(v.selfie) ? [{ uid: d.id, selfie: v.selfie, createdAt: (v.createdAt as Timestamp | undefined)?.toMillis?.() ?? 0 }] : [];
  }).sort((a, b) => a.createdAt - b.createdAt);
}

/** Decisão do moderador. A selfie é apagada em qualquer decisão; aprovar liga o selo no mesmo lote. */
export async function decideVerification(moderator: string, uid: string, approve: boolean) {
  if (moderator === uid) throw new Error('Você não pode decidir o próprio pedido.');
  const batch = writeBatch(db());
  batch.update(doc(db(), 'verificationRequests', uid), { status: approve ? 'approved' : 'rejected', selfie: null, reviewedBy: moderator, reviewedAt: serverTimestamp() });
  if (approve) batch.update(doc(db(), 'profiles', uid), { verified: true });
  await batch.commit();
}
