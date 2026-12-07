import {hex,keyPair,open,seal,safetyCode,validPublicKey,type ChatPayload} from '@/lib/chatCrypto';
const a=keyPair(new Uint8Array(32).fill(11)),b=keyPair(new Uint8Array(32).fill(22)),c=keyPair(new Uint8Array(32).fill(33));
const ap=hex(a.publicKey),bp=hex(b.publicKey),cp=hex(c.publicKey),nonce=new Uint8Array(24).fill(41);
const p:ChatPayload={v:2,requestId:'a:b',id:'message1',from:'a',to:'b',text:'Olá 🔐, tudo bem?'};
const {text,...expected}=p;
test('criptografia de verdade: ambos os participantes abrem, terceiro não',()=>{
 const encrypted=seal(p,a.secretKey,bp,nonce);
 expect(encrypted).not.toContain(text);
 expect(open(encrypted,b.secretKey,ap,expected)).toBe(text);
 expect(open(encrypted,a.secretKey,bp,expected)).toBe(text);
 expect(()=>open(encrypted,c.secretKey,ap,expected)).toThrow();
});
test('adulteração e replay em outro contexto são recusados',()=>{
 const encrypted=seal(p,a.secretKey,bp,nonce);
 const tampered=encrypted.slice(0,-1)+(encrypted.endsWith('a')?'b':'a');
 expect(()=>open(tampered,b.secretKey,ap,expected)).toThrow();
 expect(()=>open(encrypted,b.secretKey,ap,{...expected,id:'another'})).toThrow();
 expect(()=>open(encrypted,b.secretKey,ap,{...expected,requestId:'other'})).toThrow();
 expect(()=>open(encrypted,b.secretKey,ap,{...expected,from:'b',to:'a'})).toThrow();
});
test('código igual nos dois aparelhos e diferente para outro contato',()=>{
 expect(safetyCode(ap,bp,'a:b')).toBe(safetyCode(bp,ap,'a:b'));
 expect(safetyCode(ap,bp,'a:b')).not.toBe(safetyCode(ap,cp,'a:b'));
 expect(()=>validPublicKey('00'.repeat(32))).toThrow();
});
test('mensagem vazia e maior que o limite são recusadas',()=>{
 expect(()=>seal({...p,text:' '},a.secretKey,bp,nonce)).toThrow();
 expect(()=>seal({...p,text:'x'.repeat(2001)},a.secretKey,bp,nonce)).toThrow();
});
