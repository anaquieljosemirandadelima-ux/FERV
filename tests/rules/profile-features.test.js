// Regras de perfil: galeria, gênero/orientação, disponível agora, presença no Perto, status 24 h,
// quem viu seu perfil e verificação por selfie. Rodam no emulador (ver integration-checks.yml).
const { assertFails, assertSucceeds, initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { collection, doc, getDoc, getDocs, limit, query, where, serverTimestamp, setDoc, Timestamp, updateDoc, deleteDoc, writeBatch } = require('firebase/firestore');
const { readFileSync } = require('fs');
const path = require('path');

let env;
const years = (n) => { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - n); d.setUTCHours(0, 0, 0, 0); return Timestamp.fromDate(d); };
const baseProfile = (extra = {}) => ({ displayName: 'Ana', age: 25, photoURL: null, bio: '', heightCm: null, weightKg: null, bodyType: null, styles: [], lookingFor: [], interests: [], visible: true, updatedAt: serverTimestamp(), ...extra });
const JPEG = 'data:image/jpeg;base64,' + 'A'.repeat(400);
const BIG_JPEG = 'data:image/jpeg;base64,' + 'A'.repeat(700000);
const day = () => Math.floor(Date.now() / 86400000);

const fs = (uid, claims) => env.authenticatedContext(uid, claims).firestore();
async function signup(uid, extra = {}) {
  const db = fs(uid);
  const b = writeBatch(db);
  b.set(doc(db, 'users', uid), { email: uid + '@x.com', birthDate: years(25), adultSelfDeclared: true, termsAcceptedAt: serverTimestamp(), createdAt: serverTimestamp() });
  b.set(doc(db, 'profiles', uid), baseProfile(extra));
  return b.commit();
}
// Dados de apoio gravados sem regras (como faria o servidor).
const admin = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
const accept = (a, b) => admin((db) => setDoc(doc(db, 'requests', a + ':' + b), { from: a, to: b, status: 'accepted', createdAt: Timestamp.now(), updatedAt: Timestamp.now() }));
const discover = (uid, at = Timestamp.now()) => admin((db) => setDoc(doc(db, 'discoveries', uid), { geohash: '7pk3xbcde', updatedAt: at }));

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-perfil', firestore: { rules: readFileSync(path.join(__dirname, '../../firestore.rules'), 'utf8') } });
});
afterEach(() => env.clearFirestore());
afterAll(() => env.cleanup());

describe('perfil: campos novos', () => {
  test('cadastro com joinedAt do servidor; joinedAt falso ou selo próprio são recusados', async () => {
    await assertSucceeds(signup('ana', { joinedAt: serverTimestamp() }));
    await assertFails(signup('bia', { joinedAt: Timestamp.fromMillis(Date.now() - 86400000) }));
    await assertFails(signup('caio', { verified: true }));
  });
  test('gênero e orientação opcionais, só da lista', async () => {
    await signup('ana');
    const db = fs('ana'), ref = doc(db, 'profiles', 'ana');
    await assertSucceeds(updateDoc(ref, { gender: 'Homem cis', orientation: 'Gay', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { gender: null, orientation: null, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { gender: 'Robô', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { orientation: 'x'.repeat(20), updatedAt: serverTimestamp() }));
  });
  test('joinedAt não muda depois', async () => {
    await signup('ana', { joinedAt: serverTimestamp() });
    await assertFails(updateDoc(doc(fs('ana'), 'profiles', 'ana'), { joinedAt: Timestamp.now(), updatedAt: serverTimestamp() }));
  });
  test('disponível agora: até 2 h', async () => {
    await signup('ana');
    const ref = doc(fs('ana'), 'profiles', 'ana');
    await assertSucceeds(updateDoc(ref, { availableUntil: Timestamp.fromMillis(Date.now() + 110 * 60000), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { availableUntil: null, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { availableUntil: Timestamp.fromMillis(Date.now() + 5 * 3600000), updatedAt: serverTimestamp() }));
  });
  test('lista de fotos: só posições p1..p6, sem repetir, no máximo 6; miniatura limitada', async () => {
    await signup('ana');
    const ref = doc(fs('ana'), 'profiles', 'ana');
    await assertSucceeds(updateDoc(ref, { photos: ['p2', 'p1'], photoThumb: JPEG, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { photos: ['p7'], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { photos: ['p1', 'p1'], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { photoThumb: 'data:image/png;base64,AAAA', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { photoThumb: 'data:image/jpeg;base64,' + 'A'.repeat(61000), updatedAt: serverTimestamp() }));
  });
});

describe('galeria de fotos', () => {
  test('dono grava foto listada no mesmo lote; outra conta lê; anônimo e bloqueado não', async () => {
    await signup('ana'); await signup('bia'); await signup('caio');
    const db = fs('ana'), b = writeBatch(db);
    b.update(doc(db, 'profiles', 'ana'), { photos: ['p1'], updatedAt: serverTimestamp() });
    b.set(doc(db, 'profiles', 'ana', 'photos', 'p1'), { data: JPEG, updatedAt: serverTimestamp() });
    await assertSucceeds(b.commit());
    await assertSucceeds(getDoc(doc(fs('bia'), 'profiles', 'ana', 'photos', 'p1')));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'profiles', 'ana', 'photos', 'p1')));
    await admin((x) => setDoc(doc(x, 'users', 'ana', 'blocks', 'caio'), { createdAt: Timestamp.now() }));
    await assertFails(getDoc(doc(fs('caio'), 'profiles', 'ana', 'photos', 'p1')));
    await assertFails(getDocs(query(collection(fs('bia'), 'profiles', 'ana', 'photos'), limit(6))));
    await assertSucceeds(getDocs(query(collection(db, 'profiles', 'ana', 'photos'), limit(6))));
  });
  test('foto fora da lista, posição inválida, formato errado, grande demais ou de outra conta é recusada', async () => {
    await signup('ana'); await signup('bia');
    const db = fs('ana');
    await updateDoc(doc(db, 'profiles', 'ana'), { photos: ['p1'], updatedAt: serverTimestamp() });
    await assertFails(setDoc(doc(db, 'profiles', 'ana', 'photos', 'p2'), { data: JPEG, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'profiles', 'ana', 'photos', 'x9'), { data: JPEG, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'profiles', 'ana', 'photos', 'p1'), { data: 'data:image/png;base64,AAAA', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'profiles', 'ana', 'photos', 'p1'), { data: BIG_JPEG, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'profiles', 'ana', 'photos', 'p1'), { data: JPEG, extra: 1, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(fs('bia'), 'profiles', 'ana', 'photos', 'p1'), { data: JPEG, updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(db, 'profiles', 'ana', 'photos', 'p1'), { data: JPEG, updatedAt: serverTimestamp() }));
  });
  test('foto fora da lista do perfil não é lida por outra conta', async () => {
    await signup('ana', { photos: ['p1'] }); await signup('bia');
    await admin((x) => setDoc(doc(x, 'profiles', 'ana', 'photos', 'p2'), { data: JPEG, updatedAt: Timestamp.now() }));
    await assertFails(getDoc(doc(fs('bia'), 'profiles', 'ana', 'photos', 'p2')));
    await assertSucceeds(getDoc(doc(fs('ana'), 'profiles', 'ana', 'photos', 'p2')));
  });
  test('perfil oculto esconde as fotos', async () => {
    await signup('ana', { photos: ['p1'] }); await signup('bia');
    await setDoc(doc(fs('ana'), 'profiles', 'ana', 'photos', 'p1'), { data: JPEG, updatedAt: serverTimestamp() });
    await updateDoc(doc(fs('ana'), 'profiles', 'ana'), { visible: false, updatedAt: serverTimestamp() });
    await assertFails(getDoc(doc(fs('bia'), 'profiles', 'ana', 'photos', 'p1')));
  });
});

describe('selo verificado', () => {
  const snap = (extra = {}) => ({ photos: [], photoURL: null, photoThumb: null, ...extra });
  async function pending(uid, extra = {}) {
    await setDoc(doc(fs(uid), 'verificationRequests', uid), { selfie: JPEG, status: 'pending', createdAt: serverTimestamp(), ...snap(extra) });
  }
  async function approve(m, uid) {
    let r; await admin(async (x) => { r = (await getDoc(doc(x, 'verificationRequests', uid))).data(); });
    const b = writeBatch(m);
    b.update(doc(m, 'verificationRequests', uid), { status: 'approved', selfie: null, reviewedBy: 'mod', reviewedAt: serverTimestamp(), createdAt: r.createdAt, photos: r.photos, photoURL: r.photoURL, photoThumb: r.photoThumb });
    b.update(doc(m, 'profiles', uid), { verified: true });
    return b.commit();
  }
  test('dono não liga o selo', async () => {
    await signup('ana');
    await assertFails(updateDoc(doc(fs('ana'), 'profiles', 'ana'), { verified: true, updatedAt: serverTimestamp() }));
  });
  test('pedido: dono envia selfie; outra conta não lê nem envia; selfie inválida é recusada', async () => {
    await signup('ana'); await signup('bia');
    await assertFails(setDoc(doc(fs('ana'), 'verificationRequests', 'ana'), { selfie: 'oi', status: 'pending', createdAt: serverTimestamp(), ...snap() }));
    await assertFails(setDoc(doc(fs('ana'), 'verificationRequests', 'ana'), { selfie: JPEG, status: 'approved', createdAt: serverTimestamp(), ...snap() }));
    await assertFails(setDoc(doc(fs('bia'), 'verificationRequests', 'ana'), { selfie: JPEG, status: 'pending', createdAt: serverTimestamp(), ...snap() }));
    await pending('ana');
    await assertSucceeds(getDoc(doc(fs('ana'), 'verificationRequests', 'ana')));
    await assertFails(getDoc(doc(fs('bia'), 'verificationRequests', 'ana')));
    await assertFails(getDocs(query(collection(fs('bia'), 'verificationRequests'), where('status', '==', 'pending'), limit(20))));
    // Enquanto pendente, o dono não troca o pedido por "aprovado".
    await assertFails(updateDoc(doc(fs('ana'), 'verificationRequests', 'ana'), { status: 'approved' }));
  });
  test('moderador lista a fila, aprova e liga o selo no mesmo lote; selfie é apagada', async () => {
    await signup('ana'); await signup('mod');
    await pending('ana');
    const m = fs('mod', { fervModerator: true });
    await assertSucceeds(getDocs(query(collection(m, 'verificationRequests'), where('status', '==', 'pending'), limit(20))));
    // Sem aprovar o pedido, o selo não liga.
    await assertFails(updateDoc(doc(m, 'profiles', 'ana'), { verified: true }));
    // Aprovar mantendo a selfie é recusado.
    const bad = writeBatch(m);
    bad.update(doc(m, 'verificationRequests', 'ana'), { status: 'approved', reviewedBy: 'mod', reviewedAt: serverTimestamp() });
    bad.update(doc(m, 'profiles', 'ana'), { verified: true });
    await assertFails(bad.commit());
    const b = writeBatch(m);
    b.update(doc(m, 'verificationRequests', 'ana'), { status: 'approved', selfie: null, reviewedBy: 'mod', reviewedAt: serverTimestamp() });
    b.update(doc(m, 'profiles', 'ana'), { verified: true });
    await assertSucceeds(b.commit());
    // Moderador não mexe em outros campos do perfil.
    await assertFails(updateDoc(doc(m, 'profiles', 'ana'), { verified: true, bio: 'x' }));
  });
  test('pedido grava as fotos do perfil no envio; sem elas ou diferentes é recusado', async () => {
    await signup('ana', { photos: ['p1'], photoThumb: JPEG });
    const ref = doc(fs('ana'), 'verificationRequests', 'ana');
    await assertFails(setDoc(ref, { selfie: JPEG, status: 'pending', createdAt: serverTimestamp() }));
    await assertFails(setDoc(ref, { selfie: JPEG, status: 'pending', createdAt: serverTimestamp(), ...snap({ photoThumb: JPEG }) }));
    await assertFails(setDoc(ref, { selfie: JPEG, status: 'pending', createdAt: serverTimestamp(), ...snap({ photos: ['p1'] }) }));
    await assertSucceeds(setDoc(ref, { selfie: JPEG, status: 'pending', createdAt: serverTimestamp(), ...snap({ photos: ['p1'], photoThumb: JPEG }) }));
  });
  test('selo não liga se as fotos do perfil mudaram depois do pedido', async () => {
    await signup('ana', { photos: ['p1'], photoThumb: JPEG }); await signup('mod');
    await pending('ana', { photos: ['p1'], photoThumb: JPEG });
    // Troca a miniatura depois de pedir (sem foto nova): a aprovação é recusada.
    await updateDoc(doc(fs('ana'), 'profiles', 'ana'), { photoThumb: 'data:image/jpeg;base64,' + 'B'.repeat(400), updatedAt: serverTimestamp() });
    const m = fs('mod', { fervModerator: true });
    await assertFails(approve(m, 'ana'));
    // Voltando às mesmas fotos, aprova.
    await updateDoc(doc(fs('ana'), 'profiles', 'ana'), { photoThumb: JPEG, updatedAt: serverTimestamp() });
    await assertSucceeds(approve(m, 'ana'));
  });
  test('moderador precisa reenviar as fotos e o horário do pedido que viu', async () => {
    await signup('ana'); await signup('mod');
    await pending('ana');
    const m = fs('mod', { fervModerator: true }), b = writeBatch(m);
    b.update(doc(m, 'verificationRequests', 'ana'), { status: 'approved', selfie: null, reviewedBy: 'mod', reviewedAt: serverTimestamp(), photos: ['p1'] });
    b.update(doc(m, 'profiles', 'ana'), { verified: true });
    await assertFails(b.commit());
    const c = writeBatch(m);
    c.update(doc(m, 'verificationRequests', 'ana'), { status: 'approved', selfie: null, reviewedBy: 'mod', reviewedAt: serverTimestamp(), createdAt: Timestamp.fromMillis(1000) });
    c.update(doc(m, 'profiles', 'ana'), { verified: true });
    await assertFails(c.commit());
  });
  test('foto nova com pedido pendente exige cancelar o pedido no mesmo lote', async () => {
    await signup('ana', { photos: ['p1'] });
    await pending('ana', { photos: ['p1'] });
    const db = fs('ana');
    await assertFails(setDoc(doc(db, 'profiles', 'ana', 'photos', 'p1'), { data: JPEG, updatedAt: serverTimestamp() }));
    const b = writeBatch(db);
    b.set(doc(db, 'profiles', 'ana', 'photos', 'p1'), { data: JPEG, updatedAt: serverTimestamp() });
    b.delete(doc(db, 'verificationRequests', 'ana'));
    await assertSucceeds(b.commit());
  });
  test('conta sem claim não aprova; moderador não aprova o próprio pedido', async () => {
    await signup('ana'); await signup('mod'); await signup('bia');
    await pending('mod');
    await pending('ana');
    const fake = fs('bia', { fervModerator: false });
    await assertFails(updateDoc(doc(fake, 'verificationRequests', 'ana'), { status: 'approved', selfie: null, reviewedBy: 'bia', reviewedAt: serverTimestamp() }));
    const m = fs('mod', { fervModerator: true }), b = writeBatch(m);
    b.update(doc(m, 'verificationRequests', 'mod'), { status: 'approved', selfie: null, reviewedBy: 'mod', reviewedAt: serverTimestamp() });
    b.update(doc(m, 'profiles', 'mod'), { verified: true, updatedAt: serverTimestamp() });
    await assertFails(b.commit());
    await assertFails(updateDoc(doc(m, 'verificationRequests', 'ana'), { status: 'approved', selfie: null, reviewedBy: 'outro', reviewedAt: serverTimestamp() }));
  });
  test('verificado: editar texto mantém o selo; foto nova exige tirar o selo', async () => {
    await signup('ana', { photos: ['p1'] });
    await admin((x) => updateDoc(doc(x, 'profiles', 'ana'), { verified: true }));
    const db = fs('ana'), ref = doc(db, 'profiles', 'ana');
    await assertSucceeds(updateDoc(ref, { bio: 'Oi', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { photos: ['p1', 'p2'], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { photoURL: 'https://example.com/a.jpg', updatedAt: serverTimestamp() }));
    // Miniatura do card (Perto/Status) nova também exige tirar o selo; apagar a miniatura não.
    await assertFails(updateDoc(ref, { photoThumb: JPEG, updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { photoThumb: JPEG, verified: false, updatedAt: serverTimestamp() }));
    await admin((x) => updateDoc(doc(x, 'profiles', 'ana'), { verified: true }));
    await assertFails(updateDoc(ref, { photoThumb: 'data:image/jpeg;base64,' + 'B'.repeat(400), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { photoThumb: null, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'profiles', 'ana', 'photos', 'p1'), { data: JPEG, updatedAt: serverTimestamp() }));
    const b = writeBatch(db);
    b.update(ref, { photos: ['p1', 'p2'], verified: false, updatedAt: serverTimestamp() });
    b.set(doc(db, 'profiles', 'ana', 'photos', 'p2'), { data: JPEG, updatedAt: serverTimestamp() });
    await assertSucceeds(b.commit());
    // Já verificado não abre pedido novo.
    await admin((x) => updateDoc(doc(x, 'profiles', 'ana'), { verified: true }));
    await assertFails(setDoc(doc(db, 'verificationRequests', 'ana'), { selfie: JPEG, status: 'pending', createdAt: serverTimestamp(), ...snap({ photos: ['p1', 'p2'] }) }));
  });
});

describe('presença (online / visto por último)', () => {
  const presence = (uid) => setDoc(doc(fs(uid), 'presence', uid), { visible: true, online: true, activeAt: serverTimestamp() });
  test('descoberta ativa não libera a leitura direta (quem está perto recebe pelo servidor, com distância)', async () => {
    await signup('ana'); await signup('bia');
    await presence('ana');
    await discover('ana'); await discover('bia');
    await assertFails(getDoc(doc(fs('bia'), 'presence', 'ana')));
  });
  test('bloqueio ou presença oculta escondem do contato', async () => {
    await signup('ana'); await signup('bia');
    await presence('ana'); await accept('ana', 'bia');
    await admin((x) => setDoc(doc(x, 'users', 'bia', 'blocks', 'ana'), { createdAt: Timestamp.now() }));
    await assertFails(getDoc(doc(fs('bia'), 'presence', 'ana')));
    await admin((x) => deleteDoc(doc(x, 'users', 'bia', 'blocks', 'ana')));
    await assertSucceeds(getDoc(doc(fs('bia'), 'presence', 'ana')));
    await setDoc(doc(fs('ana'), 'presence', 'ana'), { visible: false, activeAt: serverTimestamp() });
    await assertFails(getDoc(doc(fs('bia'), 'presence', 'ana')));
  });
  test('contato aceito continua lendo sem descoberta', async () => {
    await signup('ana'); await signup('bia');
    await presence('ana'); await accept('ana', 'bia');
    await assertSucceeds(getDoc(doc(fs('bia'), 'presence', 'ana')));
  });
  test('ninguém grava presença de outra pessoa nem campos extras', async () => {
    await signup('ana'); await signup('bia');
    await assertFails(setDoc(doc(fs('bia'), 'presence', 'ana'), { visible: true, online: true, activeAt: serverTimestamp() }));
    await assertFails(setDoc(doc(fs('ana'), 'presence', 'ana'), { visible: true, online: true, activeAt: serverTimestamp(), lat: 1 }));
  });
});

describe('quem viu seu perfil', () => {
  const visit = (viewer, owner, id = viewer + '_' + day(), data = {}) => setDoc(doc(fs(viewer), 'users', owner, 'profileViews', id), { viewer, at: serverTimestamp(), ...data });
  test('visitante registra a própria visita; dono lê; visitante e terceiros não leem', async () => {
    await signup('ana'); await signup('bia'); await signup('caio');
    await assertSucceeds(visit('bia', 'ana'));
    await assertSucceeds(visit('bia', 'ana'));
    await assertSucceeds(getDocs(query(collection(fs('ana'), 'users', 'ana', 'profileViews'), limit(200))));
    await assertFails(getDocs(query(collection(fs('bia'), 'users', 'ana', 'profileViews'), limit(200))));
    await assertFails(getDoc(doc(fs('caio'), 'users', 'ana', 'profileViews', 'bia_' + day())));
    await assertSucceeds(deleteDoc(doc(fs('ana'), 'users', 'ana', 'profileViews', 'bia_' + day())));
  });
  test('não forja visitante: ID, campo viewer, dia, horário e autovisita', async () => {
    await signup('ana'); await signup('bia'); await signup('caio');
    await assertFails(visit('bia', 'ana', 'caio_' + day()));
    await assertFails(visit('bia', 'ana', 'bia_' + day(), { viewer: 'caio' }));
    await assertFails(visit('bia', 'ana', 'bia_' + (day() - 3)));
    await assertFails(setDoc(doc(fs('bia'), 'users', 'ana', 'profileViews', 'bia_' + day()), { viewer: 'bia', at: Timestamp.fromMillis(Date.now() - 3600000) }));
    await assertFails(visit('ana', 'ana'));
    await assertFails(visit('bia', 'ana', 'bia_' + day(), { extra: true }));
  });
  test('perfil oculto do visitante, bloqueio ou dono oculto impedem o registro', async () => {
    await signup('ana'); await signup('bia'); await signup('caio');
    await updateDoc(doc(fs('bia'), 'profiles', 'bia'), { visible: false, updatedAt: serverTimestamp() });
    await assertFails(visit('bia', 'ana'));
    await admin((x) => setDoc(doc(x, 'users', 'ana', 'blocks', 'caio'), { createdAt: Timestamp.now() }));
    await assertFails(visit('caio', 'ana'));
  });
  test('visita com mais de 7 dias não é lida individualmente', async () => {
    await signup('ana');
    await admin((x) => setDoc(doc(x, 'users', 'ana', 'profileViews', 'bia_1'), { viewer: 'bia', at: Timestamp.fromMillis(Date.now() - 8 * 86400000) }));
    await assertFails(getDoc(doc(fs('ana'), 'users', 'ana', 'profileViews', 'bia_1')));
  });
});

describe('status 24 h', () => {
  // Um minuto de folga contra relógio adiantado no emulador (como o app faz com o relógio do servidor).
  const since = () => Timestamp.fromMillis(Date.now() - 24 * 3600000 + 60000);
  function post(uid, slot, item) {
    const db = fs(uid), b = writeBatch(db);
    b.set(doc(db, 'statuses', uid), { updatedAt: serverTimestamp() });
    b.set(doc(db, 'statuses', uid, 'statusItems', slot), { kind: 'image', image: JPEG, text: '', color: '#FACC15', createdAt: serverTimestamp(), ...item });
    return b.commit();
  }
  test('dono publica foto ou texto; contato aceito lê; outros não', async () => {
    await signup('ana'); await signup('bia'); await signup('caio');
    await accept('ana', 'bia');
    await assertSucceeds(post('ana', 's1', {}));
    await assertSucceeds(post('ana', 's2', { kind: 'text', image: null, text: 'Bora?', color: '#EC4899' }));
    await assertSucceeds(getDoc(doc(fs('bia'), 'statuses', 'ana')));
    await assertSucceeds(getDoc(doc(fs('bia'), 'statuses', 'ana', 'statusItems', 's1')));
    await assertSucceeds(getDocs(query(collection(fs('bia'), 'statuses', 'ana', 'statusItems'), where('createdAt', '>', since()), limit(10))));
    await assertSucceeds(getDocs(query(collection(fs('ana'), 'statuses', 'ana', 'statusItems'), limit(10))));
    await assertFails(getDoc(doc(fs('caio'), 'statuses', 'ana')));
    await assertFails(getDocs(query(collection(fs('caio'), 'statuses', 'ana', 'statusItems'), where('createdAt', '>', since()), limit(10))));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'statuses', 'ana', 'statusItems', 's1')));
  });
  test('bloqueio esconde o status do contato', async () => {
    await signup('ana'); await signup('bia');
    await accept('ana', 'bia'); await post('ana', 's1', {});
    await admin((x) => setDoc(doc(x, 'users', 'ana', 'blocks', 'bia'), { createdAt: Timestamp.now() }));
    await assertFails(getDoc(doc(fs('bia'), 'statuses', 'ana', 'statusItems', 's1')));
  });
  test('validação: posição, formato, tamanho, horário, sem índice e conta alheia', async () => {
    await signup('ana'); await signup('bia');
    await assertFails(post('ana', 's11', {}));
    await assertFails(post('ana', 's1', { image: 'data:image/png;base64,AAAA' }));
    await assertFails(post('ana', 's1', { image: BIG_JPEG }));
    await assertFails(post('ana', 's1', { kind: 'text', image: null, text: '' }));
    await assertFails(post('ana', 's1', { text: 'x'.repeat(201) }));
    await assertFails(post('ana', 's1', { color: '#123456' }));
    await assertFails(post('ana', 's1', { createdAt: Timestamp.fromMillis(Date.now() + 86400000) }));
    await assertFails(setDoc(doc(fs('ana'), 'statuses', 'ana', 'statusItems', 's1'), { kind: 'image', image: JPEG, text: '', color: '#FACC15', createdAt: serverTimestamp() }));
    await assertFails(post('bia', 's1', {}).then(() => setDoc(doc(fs('bia'), 'statuses', 'ana', 'statusItems', 's1'), { kind: 'image', image: JPEG, text: '', color: '#FACC15', createdAt: serverTimestamp() })));
  });
  test('lista do contato exige filtro de 24 h', async () => {
    await signup('ana'); await signup('bia'); await accept('ana', 'bia'); await post('ana', 's1', {});
    const items = collection(fs('bia'), 'statuses', 'ana', 'statusItems');
    await assertFails(getDocs(query(items, limit(10))));
    await assertFails(getDocs(query(items, where('createdAt', '>', Timestamp.fromMillis(Date.now() - 48 * 3600000)), limit(10))));
    await assertSucceeds(getDocs(query(items, where('createdAt', '>', since()), limit(10))));
  });
  test('item com mais de 24 h não é lido individualmente', async () => {
    await signup('ana'); await signup('bia'); await accept('ana', 'bia');
    await admin((x) => setDoc(doc(x, 'statuses', 'ana', 'statusItems', 's1'), { kind: 'text', image: null, text: 'velho', color: '#FACC15', createdAt: Timestamp.fromMillis(Date.now() - 25 * 3600000) }));
    await assertFails(getDoc(doc(fs('bia'), 'statuses', 'ana', 'statusItems', 's1')));
  });
});
