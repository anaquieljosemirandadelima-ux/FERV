const {releaseConfig,probe}=require('../scripts/verify-release.cjs') as {releaseConfig:(e:Record<string,string>)=>string;probe:(o:string,f:typeof fetch)=>Promise<void>};
const env={EXPO_PUBLIC_FIREBASE_PROJECT_ID:'fervo-c7b72',EXPO_PUBLIC_FERV_CHAT_V3_ENABLED:'true',EXPO_PUBLIC_FERV_CHAT_V3_URL:'https://relay.example.com'};
test('release requires correct project and enabled secure chat',()=>{
 expect(releaseConfig(env)).toBe('https://relay.example.com');
 expect(()=>releaseConfig({...env,EXPO_PUBLIC_FERV_CHAT_V3_ENABLED:'false'})).toThrow();
 expect(()=>releaseConfig({...env,EXPO_PUBLIC_FIREBASE_PROJECT_ID:'other'})).toThrow();
});
test.each(['http://relay.example.com','https://user:pass@relay.example.com','https://localhost','https://127.0.0.1','https://[::1]','https://relay.example.com/path','https://relay.example.com/?token=1','https://relay.example.com/#fragment'])('rejects invalid relay origin %s',url=>{
 expect(()=>releaseConfig({...env,EXPO_PUBLIC_FERV_CHAT_V3_URL:url})).toThrow();
});
test('relay probe refuses anonymous requests on every protected route',async()=>{
 const f=jest.fn(async()=>({status:401}) as Response);await probe('https://relay.example.com',f as unknown as typeof fetch);expect(f).toHaveBeenCalledTimes(4);
});
test('disabled or anonymously accessible relay fails',async()=>{
 for(const status of [200,403,503]){const f=jest.fn(async()=>({status}) as Response);await expect(probe('https://relay.example.com',f as unknown as typeof fetch)).rejects.toThrow();}
});
