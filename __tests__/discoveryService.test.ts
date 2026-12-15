import {geohashForLocation} from 'geofire-common';
const {discoveryService,cellCenter}=require('../server/chat-v3/discovery.cjs');
const now=Date.UTC(2026,11,7),hash=geohashForLocation([-3.73,-38.52],5);
function setup(){
 const map=new Map<string,any>();
 const snapshot=(path:string)=>({id:path.split('/').pop(),exists:map.has(path),data:()=>map.get(path)});
 const ref=(path:string)=>({path});
 const db={doc:ref,getAll:async(...refs:{path:string}[])=>refs.map(r=>snapshot(r.path)),runTransaction:async(fn:any)=>fn({get:async(r:{path:string})=>snapshot(r.path),set:(r:{path:string},v:any)=>map.set(r.path,v)}),collection:()=>{const q={orderBy:()=>q,startAt:()=>q,endAt:()=>q,limit:()=>q,get:async()=>({docs:[...map.keys()].filter(k=>k.startsWith('discoveries/')).map(snapshot)})};return q;}};
 const auth={verifyIdToken:jest.fn(async()=>({uid:'alice'}))};
 const add=(uid:string,visible=true,h=hash,t=now)=>{map.set('users/'+uid,{});map.set('profiles/'+uid,{visible});map.set('discoveries/'+uid,{geohash:h,updatedAt:{toMillis:()=>t}});};
 add('alice');add('bob');add('hidden',false);add('blocked');add('reverse');add('restricted');add('stale',true,hash,now-86400001);add('far',true,geohashForLocation([51.5,0],5));
 map.set('users/alice/blocks/blocked',{});map.set('users/reverse/blocks/alice',{});map.set('accountRestrictions/restricted',{});
 return {map,auth,service:discoveryService({auth,db,now:()=>now})};
}
test('returns only eligible nearby IDs and distance bands, never raw cells',async()=>{
 const {service,auth}=setup();expect(await service.nearby('token',{radius:25})).toEqual({rows:[{uid:'bob',km:5,m:1000}]});expect(auth.verifyIdToken).toHaveBeenCalledWith('token',true);
 expect(geohashForLocation(cellCenter(hash),5)).toBe(hash);
});
test('devolve online/visto por último junto com cada resultado, respeitando presença desligada, bloqueio e conta restrita',async()=>{
 const {service,map}=setup();
 const at=(ms:number,extra={})=>({visible:true,online:true,activeAt:{toMillis:()=>ms},...extra});
 map.set('presence/bob',at(now-20000));
 for(const uid of ['blocked','reverse','restricted','far','hidden'])map.set('presence/'+uid,at(now));
 expect(await service.nearby('token',{radius:25})).toEqual({rows:[{uid:'bob',km:5,m:1000,online:true,lastSeen:now-20000}]});
 map.set('presence/bob',at(now-120000));
 expect((await service.nearby('token',{radius:25})).rows[0]).toMatchObject({online:false,lastSeen:now-120000});
 map.set('presence/bob',at(now-1000,{online:false}));
 expect((await service.nearby('token',{radius:25})).rows[0]).toMatchObject({online:false,lastSeen:now-1000});
 // Presença desligada: nem online nem horário.
 map.set('presence/bob',{visible:false,activeAt:{toMillis:()=>now}});
 expect((await service.nearby('token',{radius:25})).rows).toEqual([{uid:'bob',km:5,m:1000}]);
 map.delete('presence/bob');
 expect((await service.nearby('token',{radius:25})).rows).toEqual([{uid:'bob',km:5,m:1000}]);
});
test('rejects arbitrary location and unauthenticated or restricted callers',async()=>{
 const {service,map,auth}=setup();await expect(service.nearby('token',{radius:25,geohash:hash})).rejects.toThrow();
 map.set('accountRestrictions/alice',{});await expect(service.nearby('token',{radius:25})).rejects.toThrow();
 auth.verifyIdToken.mockRejectedValueOnce(Error('invalid'));await expect(service.nearby('token',{radius:25})).rejects.toThrow();
});
test('requires caller location consent and limits repeated queries',async()=>{
 const {service,map}=setup();for(let i=0;i<6;i++)expect((await service.nearby('token',{radius:10})).rows).toHaveLength(1);
 expect(await service.nearby('token',{radius:10})).toEqual({rateLimited:true});
 map.delete('discoveries/alice');await expect(service.nearby('token',{radius:10})).rejects.toThrow();
});

test('distância de 5 m para todos com GPS fino',()=>{
 const {meters}=require('../server/chat-v3/discovery.cjs');
 const me:[number,number]=[-3.7319,-38.5267],other=geohashForLocation([-3.7322,-38.5267],9);
 expect(meters(me,{geohash:other,exact:true})).toBe(35);
 expect(meters(me,{geohash:other})).toBe(35);
 expect(meters(me,{geohash:geohashForLocation([-3.7322,-38.5267],5),exact:true})).toBeGreaterThanOrEqual(1000);
});
