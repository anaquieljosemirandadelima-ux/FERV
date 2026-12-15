import type {Nearby} from './social';
import {isAvailable,isNewProfile} from './profile';
export const UPDATE_INTERVAL=60*1000;
export const WRITE_INTERVAL=60*60*1000;
export const DISCOVERY_MAX_AGE=24*60*60*1000;
export const MAX_RESULTS=150;
export type NearbyFilters={name:string;minAge:number;maxAge:number;body:string|null;lookingFor:string|null;style:string|null;photoOnly:boolean;sort:'distance'|'age'};
export const DEFAULT_FILTERS:NearbyFilters={name:'',minAge:18,maxAge:100,body:null,lookingFor:null,style:null,photoOnly:false,sort:'distance'};
export function normalizeSearch(s:string){return s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();}
export function freshDiscovery(time:unknown,now=Date.now()){return typeof time==='number'&&Number.isFinite(time)&&time<=now+60000&&now-time<=DISCOVERY_MAX_AGE;}
export function shouldWrite(previous:string|null,next:string,last:number,now=Date.now()){return previous!==next||now-last>=WRITE_INTERVAL;}
export function filterNearby(rows:Nearby[],f:NearbyFilters,blocked:readonly string[]=[]){
 const excluded=new Set(blocked),name=normalizeSearch(f.name);
 return rows.filter(({uid,profile:p})=>p.visible&&!excluded.has(uid)&&p.age>=f.minAge&&p.age<=f.maxAge&&normalizeSearch(p.displayName).includes(name)&&(!f.body||p.bodyType===f.body)&&(!f.lookingFor||p.lookingFor.includes(f.lookingFor))&&(!f.style||p.styles.includes(f.style))&&(!f.photoOnly||!!p.photoURL)).sort((a,b)=>f.sort==='age'?a.profile.age-b.profile.age||dist(a)-dist(b)||a.uid.localeCompare(b.uid):dist(a)-dist(b)||a.uid.localeCompare(b.uid));
}
const dist=(r:Nearby)=>r.m??r.km*1000;
/** Aceita a nova leitura do GPS se for boa (até 100 m), não pior que a última gravada, ou se a última já tem mais de 30 min. */
export function acceptFix(acc:number,lastAcc:number,sinceLastWrite:number){return acc<=100||acc<=lastAcc*1.5||sinceLastWrite>=30*60*1000;}
/** Quem ligou "Disponível agora" aparece primeiro; o resto mantém a ordem dos filtros. */
export function availableFirst(rows:Nearby[],now=Date.now()){return [...rows.filter(r=>isAvailable(r.profile,now)),...rows.filter(r=>!isAvailable(r.profile,now))];}
export type NearbyChip='all'|'online'|'new'|'fav'|'liked';
export function chipFilter(rows:Nearby[],chip:NearbyChip,ctx:{online:ReadonlySet<string>;favorites:readonly string[];liked:ReadonlySet<string>;now?:number}){
 const now=ctx.now??Date.now();
 return rows.filter(r=>chip==='all'||(chip==='online'?ctx.online.has(r.uid):chip==='new'?isNewProfile(r.profile,now):chip==='fav'?ctx.favorites.includes(r.uid):ctx.liked.has(r.uid)));
}
