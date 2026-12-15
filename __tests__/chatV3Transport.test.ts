import nacl from 'tweetnacl';
import {createHash} from 'node:crypto';
import {createChatV3Transport,canonical,challengeText,type Challenge} from '@/lib/chatV3Transport';
import {unhex} from '@/lib/chatCrypto';
const hash=async(s:string)=>createHash('sha256').update(s).digest('hex');
const seed=new Uint8Array(32).fill(9);
test('uma ida: o aparelho monta e assina o desafio da própria conta',async()=>{
 const f=jest.fn(async(url:unknown,opts:RequestInit)=>{
  expect(String(url)).toBe('https://example.invalid/chat/call');
  const p=JSON.parse(opts.body as string),ch=p.challenge as Challenge;
  expect(ch.uid).toBe('ana');expect(ch.actor).toBeNull();expect(ch.operation).toBe('first');expect(ch.id).toMatch(/^[0-9a-f]{64}$/);
  expect(ch.payloadHash).toBe(await hash(canonical(p.payload)));expect(ch.expiresAt).toBeGreaterThan(Date.now());expect(ch.expiresAt).toBeLessThanOrEqual(Date.now()+61000);
  expect(nacl.sign.detached.verify(challengeText(ch),unhex(p.signature),nacl.sign.keyPair.fromSeed(seed).publicKey)).toBe(true);
  return {ok:true,headers:{get:()=>null},json:async()=>({deviceId:'c'.repeat(32)})};
 }) as unknown as typeof fetch;
 const t=createChatV3Transport({url:'https://example.invalid/chat',uid:'ana',getToken:async()=>'test',seed,hash,fetcher:f});
 expect(await t.enroll()).toEqual({deviceId:'c'.repeat(32)});
 expect(f).toHaveBeenCalledTimes(1);
});
test('servidor antigo (sem /call): assina desafio vinculado a conta e payload',async()=>{
 let ch:Challenge|undefined;let calls=0;
 const f=jest.fn(async(url:unknown,opts:RequestInit)=>{
  if(String(url).endsWith('/call'))return {ok:false,status:404,json:async()=>({})};
  calls++;const p=JSON.parse(opts.body as string);
  if(calls===1){ch={id:'a'.repeat(64),uid:'ana',actor:null,operation:p.operation,payloadHash:await hash(canonical(p.payload)),expiresAt:Date.now()+120000};return {ok:true,json:async()=>ch};}
  expect(nacl.sign.detached.verify(challengeText(ch!),unhex(p.signature),nacl.sign.keyPair.fromSeed(seed).publicKey)).toBe(true);
  return {ok:true,json:async()=>({deviceId:'b'.repeat(32)})};
 }) as unknown as typeof fetch;
 const t=createChatV3Transport({url:'https://example.invalid/chat',uid:'ana',getToken:async()=>'test',seed,hash,fetcher:f});
 expect(await t.enroll()).toEqual({deviceId:'b'.repeat(32)});
 expect(calls).toBe(2);
});
test('não assina desafio de outra conta nem usa HTTP',async()=>{
 const f=jest.fn(async(url:unknown)=>String(url).endsWith('/call')?{ok:false,status:404,json:async()=>({})}:{ok:true,json:async()=>({uid:'outra'})}) as unknown as typeof fetch;
 const opts={url:'https://example.invalid',uid:'ana',getToken:async()=>'test',seed,hash,fetcher:f};
 await expect(createChatV3Transport(opts).enroll()).rejects.toThrow(/Desafio/);
 expect(f).toHaveBeenCalledTimes(2);
 expect(()=>createChatV3Transport({...opts,url:'http://example.invalid'})).toThrow(/HTTPS/);
});

test('uma ida não depende do gerador interno do tweetnacl (no PRNG no Android)',async()=>{
 const spy=jest.spyOn(nacl,'randomBytes').mockImplementation(()=>{throw new Error('no PRNG');});
 const f=jest.fn(async()=>({ok:true,headers:{get:()=>null},json:async()=>({deviceId:'d'.repeat(32)})})) as unknown as typeof fetch;
 const t=createChatV3Transport({url:'https://example.invalid',uid:'ana',getToken:async()=>'test',seed,hash,fetcher:f,random:n=>new Uint8Array(n).fill(7)});
 expect(await t.enroll()).toEqual({deviceId:'d'.repeat(32)});
 spy.mockRestore();
});
