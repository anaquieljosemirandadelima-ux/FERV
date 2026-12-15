/* eslint-disable @typescript-eslint/no-require-imports */
const {authority,proofText}=require('../server/chat-v3/authority.cjs');
const {generateKeyPairSync,sign}=require('node:crypto');

function setup(authTime:()=>number){
  const data=new Map<string,any>();let t=1_000_000_000_000;
  const store={atomic:async(fn:any)=>{const snap=new Map(data);try{return await fn({get:async(p:string)=>data.has(p)?structuredClone(data.get(p)):null,create:(p:string,v:any)=>{if(data.has(p))throw Error('exists');data.set(p,v);},set:(p:string,v:any)=>data.set(p,v),delete:(p:string)=>data.delete(p)});}catch(e){data.clear();for(const[k,v]of snap)data.set(k,v);throw e;}}};
  data.set('users/ana',{});
  const a=authority({auth:{verifyIdToken:async()=>({uid:'ana',auth_time:authTime()})},store,now:()=>t});
  const key=()=>{const {publicKey,privateKey}=generateKeyPairSync('ed25519');return {pub:publicKey.export({format:'der',type:'spki'}).subarray(12).toString('hex'),priv:privateKey};};
  const run=async(op:string,payload:any,k:any)=>{const ch=await a.issue('x',op,null,payload);return a.execute('x',ch.id,payload,sign(null,proofText(ch),k.priv).toString('hex'));};
  return {data,key,run,advance:(ms:number)=>{t+=ms;},now:()=>t};
}

test('celular novo assume a conta e desativa o anterior', async()=>{
  let s:any;s=setup(()=>Math.floor(s.now()/1000));
  const k1=s.key(),k2=s.key();
  const first=await s.run('first',{signingPublicKey:k1.pub},k1);
  const next=await s.run('replace',{signingPublicKey:k2.pub},k2);
  const acc=s.data.get('chatV3Accounts/ana');
  expect(next.replaced).toBe(1);expect(acc.activeCount).toBe(1);expect(acc.devices).toEqual([next.deviceId]);
  expect(s.data.get('chatV3Accounts/ana/devices/'+first.deviceId).active).toBe(false);
  expect((await s.run('resolveDevice',{signingPublicKey:k1.pub},k1)).revoked).toBe(true);
  await expect(s.run('replace',{signingPublicKey:k2.pub},k2)).rejects.toThrow('already registered');
});

test('trocar de celular exige login recente', async()=>{
  let s:any;const login=1_000_000_000;s=setup(()=>login);
  const k1=s.key(),k2=s.key();
  await s.run('first',{signingPublicKey:k1.pub},k1);
  s.advance(600000);
  await expect(s.run('replace',{signingPublicKey:k2.pub},k2)).rejects.toThrow('Recent Google authentication required');
});
