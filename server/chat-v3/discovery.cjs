'use strict';
const {geohashQueryBounds,distanceBetween}=require('geofire-common');
const HASH=/^[0123456789bcdefghjkmnpqrstuvwxyz]{5}([0123456789bcdefghjkmnpqrstuvwxyz]{4})?$/,UID=/^[A-Za-z0-9_-]{1,128}$/;
const WINDOW=300000,MAX_AGE=86400000,ONLINE_MS=60000;
function cellCenter(hash){
 if(typeof hash!=='string'||!/^[0123456789bcdefghjkmnpqrstuvwxyz]{1,9}$/.test(hash))throw Error('Invalid cell');
 let even=true,lat=[-90,90],lng=[-180,180];
 for(const ch of hash){const v='0123456789bcdefghjkmnpqrstuvwxyz'.indexOf(ch);for(let bit=4;bit>=0;bit--){const r=even?lng:lat,mid=(r[0]+r[1])/2;if((v>>bit)&1)r[0]=mid;else r[1]=mid;even=!even;}}
 return [(lat[0]+lat[1])/2,(lng[0]+lng[1])/2];
}
function fresh(d,time){const t=d?.updatedAt?.toMillis?.();return typeof d?.geohash==='string'&&HASH.test(d.geohash)&&Number.isFinite(t)&&t<=time+60000&&t>=time-MAX_AGE;}
function bounds(center,radius){return [...new Map(geohashQueryBounds(center,(radius+5)*1000).map(([a,b])=>[a.slice(0,5)+':'+b.slice(0,5),[a.slice(0,5),b.slice(0,5)+'~']])).values()];}
// Distância em metros para o app novo: precisão de 5 m para todos (decisão do dono do app, 2026-12-08).
// Aparelhos antigos que ainda mandam célula de 5 caracteres ficam arredondados em 1 km.
function meters(center,target){
 if(target.geohash.length===9)return Math.max(5,Math.ceil(distanceBetween(center,cellCenter(target.geohash))*200)*5);
 return Math.max(1000,Math.ceil(distanceBetween(center,cellCenter(target.geohash.slice(0,6))))*1000);
}
// Online/visto por último para quem já passou pelos filtros da busca (distância, bloqueio, conta restrita).
// Presença desligada (documento apagado ou visible:false) não devolve nada; só o horário, nunca local.
function seenOf(d,time){
 const t=d?.activeAt?.toMillis?.();if(d?.visible!==true||!Number.isFinite(t)||t>time+60000)return {};
 return {online:d.online!==false&&time-t<ONLINE_MS,lastSeen:Math.floor(t)};
}
function discoveryService({auth,db,now=Date.now}){
 async function nearby(token,input){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==1||![10,25,50].includes(input.radius))throw Error('Invalid radius');
  const {uid}=await auth.verifyIdToken(token,true);if(typeof uid!=='string'||!UID.test(uid))throw Error('Authentication required');
  const time=now(),windowStart=Math.floor(time/WINDOW)*WINDOW;
  const own=await db.runTransaction(async tx=>{
   const [user,profile,restriction,cell,quota]=await Promise.all(['users','profiles','accountRestrictions','discoveries','discoveryLimits'].map(n=>tx.get(db.doc(n+'/'+uid))));
   if(!user.exists||profile.data()?.visible!==true||restriction.exists||!fresh(cell.data(),time))throw Error('Discovery unavailable');
   const q=quota.data(),count=q?.windowStart===windowStart?q.count:0;if(!Number.isSafeInteger(count)||count<0||count>=6)return null;
   tx.set(db.doc('discoveryLimits/'+uid),{windowStart,count:count+1});return cell.data().geohash;
  });
  if(!own)return {rateLimited:true};
  const center=cellCenter(own),candidates=new Map();
  for(const [a,b] of bounds(center,input.radius)){
   const snap=await db.collection('discoveries').orderBy('geohash').startAt(a).endAt(b).limit(40).get();
   for(const d of snap.docs){if(d.id===uid||!UID.test(d.id)||!fresh(d.data(),time))continue;const km=distanceBetween(center,cellCenter(d.data().geohash));if(km<=input.radius)candidates.set(d.id,km);}
  }
  const sorted=[...candidates].sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0])).slice(0,150),rows=[];
  for(let i=0;i<sorted.length;i+=20){
   const permitted=await Promise.all(sorted.slice(i,i+20).map(async([other])=>{
    const [user,profile,restriction,a,b,cell,presence]=await db.getAll(db.doc('users/'+other),db.doc('profiles/'+other),db.doc('accountRestrictions/'+other),db.doc('users/'+uid+'/blocks/'+other),db.doc('users/'+other+'/blocks/'+uid),db.doc('discoveries/'+other),db.doc('presence/'+other));
    if(!user.exists||profile.data()?.visible!==true||restriction.exists||a.exists||b.exists||!fresh(cell.data(),now()))return null;
    const target=cell.data(),km=distanceBetween(center,cellCenter(target.geohash));if(km>input.radius)return null;
    return {uid:other,km:Math.max(5,Math.ceil(km/5)*5),m:meters(center,target),...seenOf(presence.data(),now())};
   }));rows.push(...permitted.filter(Boolean));
  }
  const [user,profile,restriction,cell]=await db.getAll(...['users','profiles','accountRestrictions','discoveries'].map(n=>db.doc(n+'/'+uid)));
  if(!user.exists||profile.data()?.visible!==true||restriction.exists||!fresh(cell.data(),now())||cell.data().geohash!==own)throw Error('Discovery no longer available');
  return {rows:rows.sort((a,b)=>a.km-b.km||a.uid.localeCompare(b.uid))};
 }
 return {nearby};
}
module.exports={discoveryService,cellCenter,fresh,bounds,meters,seenOf};
