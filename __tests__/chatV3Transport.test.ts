import nacl from 'tweetnacl';
import {createHash} from 'node:crypto';
import {createChatV3Transport,canonical,challengeText,type Challenge} from '@/lib/chatV3Transport';
import {unhex} from '@/lib/chatCrypto';
const hash=async(s:string)=>createHash('sha256').update(s).digest('hex');
const seed=new Uint8Array(32).fill(9);
test('cliente assina desafio vinculado a conta e payload',async()=>{
 let ch:Challenge|undefined;let calls=0;
 const f=jest.fn(async(_url:unknown,opts:RequestInit)=>{calls++;const p=JSON.parse(opts.body as string);
  if(calls===1){ch={id:'a'.repeat(64),uid:'ana',actor:null,operation:p.operation,payloadHash:await hash(canonical(p.payload)),expiresAt:Date.now()+120000};return {ok:true,json:async()=>ch};}
  expect(nacl.sign.detached.verify(challengeText(ch!),unhex(p.signature),nacl.sign.keyPair.fromSeed(seed).publicKey)).toBe(true);
  return {ok:true,json:async()=>({deviceId:'b'.repeat(32)})};
 }) as unknown as typeof fetch;
 const t=createChatV3Transport({url:'https://example.invalid/chat',uid:'ana',getToken:async()=>'test',seed,hash,fetcher:f});
 expect(await t.enroll()).toEqual({deviceId:'b'.repeat(32)});
 expect(calls).toBe(2);
});
test('não assina desafio de outra conta nem usa HTTP',async()=>{
 const f=jest.fn(async()=>({ok:true,json:async()=>({uid:'outra'})})) as unknown as typeof fetch;
 const opts={url:'https://example.invalid',uid:'ana',getToken:async()=>'test',seed,hash,fetcher:f};
 await expect(createChatV3Transport(opts).enroll()).rejects.toThrow(/Desafio/);
 expect(f).toHaveBeenCalledTimes(1);
 expect(()=>createChatV3Transport({...opts,url:'http://example.invalid'})).toThrow(/HTTPS/);
});
