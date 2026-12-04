// Testes das regras do Firestore. Rodam no emulador: veja o README.
const { assertFails, assertSucceeds, initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, getDoc, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } = require('firebase/firestore');
const { readFileSync } = require('fs');
const path = require('path');

let env;
const years = (n) => Timestamp.fromDate(new Date(Date.now() - n * 365.25 * 24 * 3600 * 1000));
const profile = (age = 25) => ({ displayName: 'Ana', age, photoURL: null, bio: '', heightCm: null, weightKg: null, bodyType: null, styles: [], lookingFor: [], interests: [], visible: true, updatedAt: serverTimestamp() });
const userDoc = (birth) => ({ email: 'a@x.com', birthDate: birth, adultSelfDeclared: true, termsAcceptedAt: serverTimestamp(), createdAt: serverTimestamp() });

async function signup(uid, birth, age = 25) {
  const db = env.authenticatedContext(uid).firestore();
  const b = writeBatch(db);
  b.set(doc(db, 'users', uid), userDoc(birth));
  b.set(doc(db, 'profiles', uid), profile(age));
  return b.commit();
}

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-perto', firestore: { rules: readFileSync(path.join(__dirname, '../../firestore.rules'), 'utf8') } });
});
afterEach(() => env.clearFirestore());
afterAll(() => env.cleanup());

test('maior de idade cria conta e perfil', async () => { await assertSucceeds(signup('ana', years(25))); });
test('menor de 18 é recusado no servidor', async () => { await assertFails(signup('bia', years(17))); });
test('não cria conta em nome de outra pessoa', async () => {
  const db = env.authenticatedContext('ana').firestore();
  await assertFails(setDoc(doc(db, 'users', 'outra'), userDoc(years(30))));
});
test('dados privados: só o dono lê', async () => {
  await signup('ana', years(25));
  await assertSucceeds(getDoc(doc(env.authenticatedContext('ana').firestore(), 'users', 'ana')));
  await assertFails(getDoc(doc(env.authenticatedContext('caio').firestore(), 'users', 'ana')));
});
test('perfil: lê quem tem conta; anônimo não lê', async () => {
  await signup('ana', years(25));
  await signup('caio', years(30), 30);
  await assertSucceeds(getDoc(doc(env.authenticatedContext('caio').firestore(), 'profiles', 'ana')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'profiles', 'ana')));
  await assertFails(getDoc(doc(env.authenticatedContext('semconta').firestore(), 'profiles', 'ana')));
});
test('edição: dono edita, idade não muda, campos estranhos são recusados', async () => {
  await signup('ana', years(25));
  const db = env.authenticatedContext('ana').firestore();
  await assertSucceeds(updateDoc(doc(db, 'profiles', 'ana'), { bio: 'Oi', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'profiles', 'ana'), { age: 19, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'profiles', 'ana'), { admin: true, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(env.authenticatedContext('caio').firestore(), 'profiles', 'ana'), { bio: 'x', updatedAt: serverTimestamp() }));
});
test('data de nascimento não pode ser alterada depois', async () => {
  await signup('ana', years(25));
  await assertFails(updateDoc(doc(env.authenticatedContext('ana').firestore(), 'users', 'ana'), { birthDate: years(40) }));
});
