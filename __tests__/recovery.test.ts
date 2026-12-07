import {hex,keyPair,recoveryCode,recoverIdentity} from '@/lib/chatCrypto';
const secret=new Uint8Array(32).fill(19),pub=hex(keyPair(secret).publicKey);
test('restaura exatamente a chave original e seu histórico',()=>expect(recoverIdentity(recoveryCode(secret),pub)).toEqual(secret));
test('recusa código de outra conta, inválido ou adulterado',()=>{expect(()=>recoverIdentity(recoveryCode(secret),hex(keyPair(new Uint8Array(32).fill(42)).publicKey))).toThrow();expect(()=>recoverIdentity('FERV2-invalido',pub)).toThrow();const c=recoveryCode(secret);expect(()=>recoverIdentity(c.slice(0,-1)+'4',pub)).toThrow();});
