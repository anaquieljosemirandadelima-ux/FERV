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

import {createPrivateKey,sign,randomBytes} from 'node:crypto';
import authorityModule from './authority.cjs';
const {authority,proofText,digest}=authorityModule;
// Deterministic serialized transaction adapter. Production uses Admin Firestore.
let data=new Map([['users/ferv-test-alice',{}],['users/ferv-test-bob',{}],['requests/ferv-test-alice:ferv-test-bob',{from:'ferv-test-alice',to:'ferv-test-bob',status:'accepted'}]]);
let tail=Promise.resolve();
const service=authority({auth:{verifyIdToken:async(token,check)=>{assert.ok(check);assert.ok(['ferv-test-alice','ferv-test-bob'].includes(token));return {uid:token,auth_time:Math.floor(Date.now()/1000)};}},store:{atomic(fn){const result=tail.then(async()=>{const next=new Map(data);const r=await fn({get:async path=>next.get(path)??null,create:(path,value)=>{assert.ok(!next.has(path));next.set(path,value);},set:(path,value)=>next.set(path,value)});data=next;return r;});tail=result.catch(()=>{});return result;}}});
async function enroll(p,userId){
 const identity=await p.storage.getIdentityKey(),raw=Buffer.from(identity.signingKey.privateKey,'base64');
 assert.equal(raw.length,32);
 const key=createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),raw]),format:'der',type:'pkcs8'});
 const publicHex=Buffer.from(identity.signingKey.publicKey,'base64').toString('hex');
 const call=async(operation,actor,payload)=>{
  const challenge=await service.issue(userId,operation,actor,payload);
  return service.execute(userId,challenge.id,payload,sign(null,proofText(challenge),key).toString('hex'));
 };
 const {deviceId}=await call('first',null,{signingPublicKey:publicHex});
 // Uma ida: desafio montado e assinado pelo aparelho.
 const direct=async(operation,payload,patch={})=>{
  const challenge={id:randomBytes(32).toString('hex'),uid:userId,actor:deviceId,operation,payloadHash:digest(payload),expiresAt:Date.now()+60000,...patch};
  const signature=sign(null,proofText(challenge),key).toString('hex');
  return {challenge,signature,run:()=>service.direct(userId,challenge,payload,signature)};
 };
 return {deviceId,direct,call:(operation,payload)=>call(operation,deviceId,payload)};
}
const parties=[];
try{
 const alice=await party('ferv-test-alice');parties.push(alice);
 const bob=await party('ferv-test-bob');parties.push(bob);
 const a=await enroll(alice,'ferv-test-alice'),b=await enroll(bob,'ferv-test-bob');
 await a.call('publishBundle',{version:1,bundles:[await bundle(alice)]});
 await b.call('publishBundle',{version:1,bundles:[await bundle(bob)]});
 const requestId='ferv-test-alice:ferv-test-bob',target={targetUid:'ferv-test-bob',targetDevice:b.deviceId,requestId};
 assert.equal((await a.call('listOwnDevices',{})).devices[0].deviceId,a.deviceId);
 {const d=await a.direct('listOwnDevices',{});assert.equal((await d.run()).devices[0].deviceId,a.deviceId);
  await assert.rejects(d.run(),/already used/);
  await assert.rejects((await a.direct('listOwnDevices',{},{expiresAt:Date.now()+600000})).run(),/time out of range/);
  await assert.rejects((await a.direct('listOwnDevices',{},{expiresAt:Date.now()-1000})).run(),/time out of range/);
  const forged=await a.direct('listOwnDevices',{});forged.challenge.operation='bundleStatus';await assert.rejects(service.direct('ferv-test-alice',forged.challenge,{},forged.signature),/Invalid device proof|payload/);
  await assert.rejects(service.direct('ferv-test-bob',(await a.direct('listOwnDevices',{})).challenge,{},'00'),/time out of range|Invalid/);}
 assert.equal((await a.call('listPeerDevices',{targetUid:target.targetUid,requestId})).devices[0].deviceId,b.deviceId);
 assert.equal((await b.call('bundleStatus',{})).remaining,1);
 const claimed=await a.call('claimBundle',target);
 assert.equal((await b.call('bundleStatus',{})).remaining,0);
 await assert.rejects(a.call('claimBundle',target),/exhausted/);
 await alice.client.establishSession(bob.client.address(),claimed.bundle);
 const text='FERV authenticated relay test 🔐';
 const ciphertext=await alice.client.encryptMessage(bob.client.address(),text);
 const messageId=randomBytes(16).toString('hex'),payload={...target,messageId,ciphertext};
 assert.equal((await a.call('sendEnvelope',payload)).duplicate,false);
 assert.equal((await a.call('sendEnvelope',payload)).duplicate,true);
 await assert.rejects(a.call('readEnvelope',{messageId}),/unavailable/);
 assert.deepEqual((await b.call('listInbox',{requestId})).items.map(x=>x.messageId),[messageId]);
 const envelope=await b.call('readEnvelope',{messageId});
 assert.equal(envelope.senderUid,'ferv-test-alice');
 assert.equal(await bob.client.decryptMessage(alice.client.address(),envelope.ciphertext),text);
 await b.call('ackEnvelope',{messageId});
 assert.equal((await b.call('listInbox',{requestId})).items.length,0);
 await assert.rejects(b.call('readEnvelope',{messageId}),/acknowledged/);
 assert.equal((await a.call('sendEnvelope',payload)).duplicate,true);
 assert.ok(!JSON.stringify([...data]).includes(text));
 data.set('users/ferv-test-bob/blocks/ferv-test-alice',{});
 await assert.rejects(a.call('sendEnvelope',{...payload,messageId:randomBytes(16).toString('hex')}),/blocked/);
 console.log('PASS: real SDK public bundles, signed device proof, one-time bundle claim, encrypted relay delivery, idempotent retry, acknowledgement and block enforcement.');
}finally{await Promise.allSettled(parties.map(p=>p.client.stop()));}
