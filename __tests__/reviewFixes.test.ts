// Correções da revisão: status só das últimas 24 h, galeria tira o selo quando a miniatura muda e cancela
// pedido de verificação pendente, pedido grava as fotos do envio, moderador aprova só o que viu,
// e online/visto por último do Perto vem da busca do servidor.
import { getDocFromServer, getDocs, setDoc, where, writeBatch } from 'firebase/firestore';
import { loadStatusItems, statusSince, STATUS_MS } from '../src/lib/statuses';
import { saveGallery } from '../src/lib/profilePhotos';
import { decideVerification, listPendingVerifications, requestVerification } from '../src/lib/verification';
import { seenFromSearch } from '../src/lib/nearbyPresence';

const ops: { op: string; path?: string; data?: Record<string, unknown> }[] = [];
jest.mock('../src/lib/firebase', () => ({ db: () => ({}) }));
jest.mock('../src/lib/serverClock', () => ({ serverNow: () => 1_800_000_000_000 }));
jest.mock('../src/lib/imageData', () => ({ isJpegDataUri: (v: unknown) => typeof v === 'string' && v.startsWith('data:image/jpeg'), shrinkToDataUri: async () => 'data:image/jpeg;base64,THUMB', THUMB_MAX_CHARS: 1, THUMB_STEPS: [] }));
jest.mock('firebase/firestore', () => {
  const path = (...p: unknown[]) => p.filter((x) => typeof x === 'string').join('/');
  return {
    doc: (_db: unknown, ...p: string[]) => ({ path: path(...p) }),
    collection: (_db: unknown, ...p: string[]) => ({ path: path(...p) }),
    query: (c: { path: string }, ...q: unknown[]) => ({ path: c.path, q }),
    where: jest.fn((f: string, o: string, v: unknown) => ({ where: [f, o, v] })),
    limit: (n: number) => ({ limit: n }),
    serverTimestamp: () => 'SERVER_TS',
    Timestamp: { fromMillis: (ms: number) => ({ ms, toMillis: () => ms }) },
    getDocs: jest.fn(async () => ({ docs: [] })),
    getDoc: jest.fn(async () => ({ data: () => ({ data: 'data:image/jpeg;base64,OLD' }) })),
    getDocFromServer: jest.fn(),
    setDoc: jest.fn(async () => {}),
    onSnapshot: jest.fn(),
    deleteDoc: jest.fn(),
    writeBatch: jest.fn(() => ({
      set: (r: { path: string }, data: Record<string, unknown>) => ops.push({ op: 'set', path: r.path, data }),
      update: (r: { path: string }, data: Record<string, unknown>) => ops.push({ op: 'update', path: r.path, data }),
      delete: (r: { path: string }) => ops.push({ op: 'delete', path: r.path }),
      commit: async () => {},
    })),
  };
});
const NOW = 1_800_000_000_000;
beforeEach(() => { ops.length = 0; jest.clearAllMocks(); });

test('status: consulta filtra createdAt das últimas 24 h (com folga contra relógio atrasado)', async () => {
  await loadStatusItems('ana');
  expect(where).toHaveBeenCalledWith('createdAt', '>', expect.objectContaining({ ms: statusSince(NOW) }));
  expect(statusSince(NOW)).toBeGreaterThan(NOW - STATUS_MS);
  expect(jest.mocked(getDocs).mock.calls[0][0]).toMatchObject({ path: 'statuses/ana/statusItems' });
});

test('galeria: miniatura refeita tira o selo e cancela pedido pendente no mesmo lote', async () => {
  jest.mocked(getDocFromServer).mockResolvedValue({ data: () => ({ status: 'pending' }) } as never);
  await saveGallery('ana', { photoURL: null, photos: ['p1', 'p2'] }, [{ kind: 'saved', slot: 'p2' }, { kind: 'saved', slot: 'p1' }]);
  expect(ops).toContainEqual({ op: 'delete', path: 'verificationRequests/ana' });
  expect(ops.find((o) => o.path === 'profiles/ana')?.data).toMatchObject({ photoThumb: 'data:image/jpeg;base64,THUMB', verified: false });
  expect(writeBatch).toHaveBeenCalledTimes(1);
});

test('galeria: sem pedido pendente não apaga o pedido (recusado continua visível)', async () => {
  jest.mocked(getDocFromServer).mockResolvedValue({ data: () => ({ status: 'rejected' }) } as never);
  await saveGallery('ana', { photoURL: null, photos: ['p1', 'p2'] }, [{ kind: 'saved', slot: 'p1' }]);
  expect(ops.some((o) => o.op === 'delete' && o.path === 'verificationRequests/ana')).toBe(false);
  expect(ops.find((o) => o.path === 'profiles/ana')?.data?.verified).toBeUndefined();
});

test('verificação: pedido grava as fotos do perfil no momento do envio', async () => {
  jest.mocked(getDocFromServer).mockResolvedValue({ data: () => ({ photos: ['p2', 'x'], photoURL: 'https://g/a.jpg', photoThumb: 'data:image/jpeg;base64,T', bio: 'oi' }) } as never);
  await requestVerification('ana', 'data:image/jpeg;base64,SELFIE');
  expect(jest.mocked(setDoc).mock.calls[0][1]).toEqual({ selfie: 'data:image/jpeg;base64,SELFIE', status: 'pending', createdAt: 'SERVER_TS', photos: ['p2'], photoURL: 'https://g/a.jpg', photoThumb: 'data:image/jpeg;base64,T' });
});

test('verificação: moderador aprova reenviando createdAt e fotos do pedido; pedido antigo só recusa', async () => {
  const stamp = { toMillis: () => 5 };
  jest.mocked(getDocs).mockResolvedValueOnce({ docs: [
    { id: 'ana', data: () => ({ selfie: 'data:image/jpeg;base64,S', status: 'pending', createdAt: stamp, photos: ['p1'], photoURL: null, photoThumb: null }) },
    { id: 'bia', data: () => ({ selfie: 'data:image/jpeg;base64,S', status: 'pending', createdAt: stamp }) },
  ] } as never);
  const [ana, bia] = await listPendingVerifications();
  expect(ana).toMatchObject({ uid: 'ana', legacy: false, photos: ['p1'] });
  expect(bia).toMatchObject({ uid: 'bia', legacy: true });
  await decideVerification('mod', ana, true);
  expect(ops).toContainEqual({ op: 'update', path: 'verificationRequests/ana', data: expect.objectContaining({ status: 'approved', createdAt: stamp, photos: ['p1'], photoURL: null, photoThumb: null }) });
  expect(ops).toContainEqual({ op: 'update', path: 'profiles/ana', data: { verified: true } });
  await expect(decideVerification('mod', bia, true)).rejects.toThrow(/antigo/);
  ops.length = 0;
  await decideVerification('mod', bia, false);
  expect(ops).toEqual([{ op: 'update', path: 'verificationRequests/bia', data: expect.objectContaining({ status: 'rejected', selfie: null }) }]);
});

test('Perto: online/visto por último vem validado da busca do servidor', () => {
  expect(seenFromSearch({})).toEqual({ online: false, lastSeen: null });
  expect(seenFromSearch({ online: true, lastSeen: 123 })).toEqual({ online: true, lastSeen: 123 });
  expect(seenFromSearch({ online: false, lastSeen: 123 })).toEqual({ online: false, lastSeen: 123 });
  expect(seenFromSearch({ online: true })).toBeUndefined();
  expect(seenFromSearch({ online: 'sim', lastSeen: 1 })).toBeUndefined();
  expect(seenFromSearch({ online: true, lastSeen: -1 })).toBeUndefined();
});
