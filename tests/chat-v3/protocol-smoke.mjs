// Isolated evaluation only. No production credentials, network relay, or user data.
// Reference: https://docs.open-e2ee.dev/start/choosing-adapters
import assert from 'node:assert/strict';
import {createSignalProtocolClient} from '@open-e2ee/signal-protocol-sdk';
import {inMemoryStore} from '@open-e2ee/signal-protocol-sdk/local/store/memory';
import {createCompositeIdentityV1,generateEcSignedPreKey,generateEcOneTimePreKeys,generateKyberLastResortPreKey,generateKemOneTimePreKeys} from '@open-e2ee/signal-protocol-sdk/keys';

async function party(userId){
  const storage=inMemoryStore();
  const client=await createSignalProtocolClient({identity:{userId,deviceId:1},adapters:{storage}});
  return {client,storage};
}
async function bundle(party){
  const identity=await party.storage.getIdentityKey();
  assert.ok(identity);
  const signed=await generateEcSignedPreKey(identity,1001);
  const [ec]=await generateEcOneTimePreKeys(1,1002);
  const kemLast=await generateKyberLastResortPreKey(identity,1003);
  const [kem]=await generateKemOneTimePreKeys(identity,1,1004);
  await party.storage.storeEcSignedPreKey(signed);
  await party.storage.storeEcOneTimePreKeys([ec]);
  await party.storage.storeKyberPreKey(kemLast);
  await party.storage.storeKemOneTimePreKeys([kem]);
  const publicSigned=k=>({keyId:k.keyId,publicKey:k.publicKey,signature:k.signature});
  return {registrationId:identity.registrationId,deviceId:1,
    identity:createCompositeIdentityV1(identity),
    ecSignedPreKey:publicSigned(signed),
    ecOneTimePreKey:{keyId:ec.keyId,publicKey:ec.publicKey},
    kemOneTimePreKey:publicSigned(kem)};
}
const parties=[];
try{
  const a=await party('ferv-test-alice');parties.push(a);
  const b=await party('ferv-test-bob');parties.push(b);
  const c=await party('ferv-test-outsider');parties.push(c);
  const publicBundle=await bundle(b);
  assert.ok(!JSON.stringify(publicBundle).includes('privateKey'));
  await a.client.establishSession(b.client.address(),publicBundle);
  const original='FERV isolated roundtrip 🛡️';
  const initial=await a.client.encryptMessage(b.client.address(),original);
  assert.notEqual(initial,original);
  assert.ok(!JSON.stringify(initial).includes(original));
  await assert.rejects(c.client.decryptMessage(a.client.address(),initial));
  assert.equal(await b.client.decryptMessage(a.client.address(),initial),original);
  const reply=await b.client.encryptMessage(a.client.address(),'reply');
  assert.equal(await a.client.decryptMessage(b.client.address(),reply),'reply');
  const first=await a.client.encryptMessage(b.client.address(),'first');
  const second=await a.client.encryptMessage(b.client.address(),'second');
  assert.notDeepEqual(first,second);
  assert.equal(await b.client.decryptMessage(a.client.address(),second),'second');
  assert.equal(await b.client.decryptMessage(a.client.address(),first),'first');
  await assert.rejects(b.client.decryptMessage(a.client.address(),first));
  console.log('PASS: PQXDH/ratchet library round trip, unrelated receiver rejection, out-of-order delivery and replay rejection.');
}finally{
  await Promise.allSettled(parties.map(p=>p.client.stop()));
}
