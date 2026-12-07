import {auth} from './firebase';
import {chatV3Enabled,chatV3Url} from './chatV3Enabled';
export type Restriction={kind:'suspended'|'deletion_requested';createdAt:number};
export type ReportRow={id:string;from:string;to:string;reason:string;createdAt:number;decision:'pending'|'dismiss'|'suspend'|'reinstate';reviewedAt:number|null};
export type PrivacyRow={uid:string;state:string;createdAt:number};
export async function isModerator(uid:string){const u=auth().currentUser;return u?.uid===uid&&(await u.getIdTokenResult()).claims.fervModerator===true;}
async function post<T>(path:string,body:object){
 if(!chatV3Enabled||!chatV3Url.startsWith('https://'))throw Error('Servidor seguro não liberado.');
 const u=auth().currentUser;if(!u)throw Error('Sessão indisponível.');
 const token=await u.getIdToken(true);if(auth().currentUser?.uid!==u.uid)throw Error('Sessão alterada.');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{const r=await fetch(chatV3Url.replace(/\/$/,'')+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal,redirect:'error'});if(!r.ok)throw Error('Operação não autorizada ou indisponível. Para decisões e exclusão, entre novamente com Google.');return await r.json() as T;}finally{clearTimeout(timer);}
}
export const listReports=(after:string|null)=>post<{rows:ReportRow[];next:string|null}>('/moderation/list',{after});
export const reviewReport=(reportId:string,decision:'dismiss'|'suspend'|'reinstate',note:string)=>post('/moderation/review',{reportId,decision,note});
export const listPrivacy=(after:string|null)=>post<{rows:PrivacyRow[];next:string|null}>('/moderation/privacy',{after});
export const requestDeletion=()=>post<{status:'pending'|'completed'}>('/privacy/delete-request',{confirm:'EXCLUIR'});
