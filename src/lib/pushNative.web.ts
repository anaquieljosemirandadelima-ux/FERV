export const pushSupported=()=>false;
export const pushEnabled=async(_uid:string)=>false;
export const enablePush=async(_uid:string)=>{throw Error('Push disponível no Android instalado.');};
export const disablePush=async(_uid:string)=>{};
export const listenPushRefresh=(_uid:string,_error:()=>void)=>()=>{};
import {chatV3Url,chatV3Enabled} from './chatV3Enabled';
import {auth} from './firebase';
export async function notifySocial(kind:'like'|'request'|'accepted',id:string){if(!chatV3Enabled||!chatV3Url.startsWith('https://')||!auth().currentUser)return;await fetch(chatV3Url.replace(/\/$/,'')+'/push/social',{method:'POST',headers:{Authorization:'Bearer '+await auth().currentUser!.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify({kind,id}),redirect:'error'});}

export const listenNotificationTap=(_tap:()=>void)=>()=>{};

export const refreshPush=async(_uid:string)=>{};
