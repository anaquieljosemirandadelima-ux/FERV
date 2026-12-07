import type {Relation} from './social';
export const otherParty=(uid:string,r:Relation)=>r.from===uid?r.to:r.from;
export const relationTime=(r:Relation)=>r.createdAt?.toMillis?.()??0;
export const requestTime=(r:Relation)=>r.updatedAt?.toMillis?.()??relationTime(r);
export function latestFirst(rows:Relation[],time=relationTime){return [...rows].sort((a,b)=>time(b)-time(a)||a.id.localeCompare(b.id));}
export function visibleRelations(uid:string,rows:Relation[],blocked:readonly string[]){
 const excluded=new Set(blocked);
 return rows.filter(r=>(r.from===uid||r.to===uid)&&!excluded.has(otherParty(uid,r)));
}
export function acceptedContacts(uid:string,rows:Relation[]){
 const seen=new Set<string>();
 return latestFirst(rows.filter(r=>r.status==='accepted'),requestTime).filter(r=>{const id=otherParty(uid,r);if(seen.has(id))return false;seen.add(id);return true;});
}
export function interactionEvents(uid:string,likes:Relation[],received:Relation[],sent:Relation[],blocked:readonly string[]){
 return [
 ...visibleRelations(uid,likes,blocked).map(r=>({key:'like:'+r.id+':'+relationTime(r),other:r.from,message:'Curtiu seu perfil',time:relationTime(r)})),
 ...visibleRelations(uid,received,blocked).filter(r=>r.status==='pending').map(r=>({key:'request:'+r.id+':'+relationTime(r),other:r.from,message:'Enviou uma solicitação de conversa',time:relationTime(r)})),
 ...visibleRelations(uid,sent,blocked).filter(r=>r.status==='accepted').map(r=>({key:'accepted:'+r.id+':'+requestTime(r),other:r.to,message:'Aceitou sua solicitação',time:requestTime(r)})),
 ].sort((a,b)=>b.time-a.time||a.key.localeCompare(b.key));
}
