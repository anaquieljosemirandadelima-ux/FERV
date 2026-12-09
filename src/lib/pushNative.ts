import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {Platform} from 'react-native';
import {auth} from './firebase';
import {chatV3Url,chatV3Enabled} from './chatV3Enabled';
const pref=(uid:string)=>'ferv.push.enabled.'+uid;
const tokenKey=(uid:string)=>'ferv.push.token.'+uid;
const syncedKey=(uid:string)=>'ferv.push.synced.'+uid;
export const pushSupported=()=>Platform.OS==='android'&&chatV3Enabled&&!!chatV3Url;
async function post(path:string,body:object){
 if(!chatV3Enabled||!chatV3Url.startsWith('https://'))throw Error('Servidor seguro indisponível.');
 const user=auth().currentUser;if(!user)throw Error('Sessão indisponível.');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{const r=await fetch(chatV3Url.replace(/\/$/,'')+'/push/'+path,{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal,redirect:'error'});if(!r.ok)throw Error('Não foi possível sincronizar notificações.');}finally{clearTimeout(timer);}
}
export async function pushEnabled(uid:string){return await AsyncStorage.getItem(pref(uid))==='true';}
export async function enablePush(uid:string,requestPermission=true){
 if(!pushSupported())throw Error('Notificações push disponíveis no Android instalado, após ativação do servidor.');
 await Notifications.setNotificationChannelAsync('ferv_activity',{name:'Atividades do FERV',importance:Notifications.AndroidImportance.HIGH,lockscreenVisibility:Notifications.AndroidNotificationVisibility.PRIVATE});
 let p=await Notifications.getPermissionsAsync();if(!p.granted&&requestPermission)p=await Notifications.requestPermissionsAsync();if(!p.granted){if(!requestPermission)await disablePush(uid);throw Error('Permissão de notificações não concedida.');}
 const token=(await Notifications.getDevicePushTokenAsync()).data;if(typeof token!=='string')throw Error('Token Android indisponível.');
 if(auth().currentUser?.uid!==uid)throw Error('Sessão alterada.');
 const previous=await AsyncStorage.getItem(tokenKey(uid));
 if(previous&&previous!==token)await post('register',{token:previous,enabled:false});
 await post('register',{token,enabled:true});await AsyncStorage.multiSet([[pref(uid),'true'],[tokenKey(uid),token],[syncedKey(uid),String(Date.now())]]);
}
export async function disablePush(uid:string){
 const token=await AsyncStorage.getItem(tokenKey(uid));
 // Turn off local refresh before unregistering to avoid token-rotation races.
 await AsyncStorage.removeItem(pref(uid));
 let server=!token,local=!token;
 if(token){try{await post('register',{token,enabled:false});server=true;}catch{}
  try{await Promise.race([Notifications.unregisterForNotificationsAsync(),new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Tempo limite')),3000))]);local=true;}catch{}
 }
 if(server||local)await AsyncStorage.multiRemove([tokenKey(uid),syncedKey(uid)]);
 await Notifications.dismissAllNotificationsAsync().catch(()=>{});await Notifications.clearLastNotificationResponseAsync().catch(()=>{});
 if(!server&&!local)throw Error('Não foi possível revogar o token remoto. Tente novamente com conexão.');
}
export async function notifySocial(kind:'like'|'request'|'accepted',id:string){
 if(!chatV3Enabled||!chatV3Url)return;
 await post('social',{kind,id});
}
export function listenPushRefresh(uid:string,onError:()=>void){
 if(!pushSupported())return ()=>{};
 const sub=Notifications.addPushTokenListener(()=>{void pushEnabled(uid).then(on=>on?enablePush(uid,false):undefined).catch(onError);});return ()=>sub.remove();
}

export function listenNotificationTap(onTap:()=>void){
 if(!pushSupported())return ()=>{};
 let live=true;const act=(r:Notifications.NotificationResponse|null)=>{if(live&&r?.notification.request.content.data?.type==='ferv_activity'){onTap();void Notifications.clearLastNotificationResponseAsync();}};
 const sub=Notifications.addNotificationResponseReceivedListener(act);void Notifications.getLastNotificationResponseAsync().then(act).catch(()=>{});
 // Com o app aberto não aparece nada; a notificação do aparelho só aparece com o app fechado ou em segundo plano.
 Notifications.setNotificationHandler({handleNotification:async()=>({shouldShowBanner:false,shouldShowList:false,shouldPlaySound:false,shouldSetBadge:false})});
 return()=>{live=false;sub.remove();Notifications.setNotificationHandler(null);};
}

export async function refreshPush(uid:string){const last=Number(await AsyncStorage.getItem(syncedKey(uid))??0);if(Date.now()-last>86400000)await enablePush(uid,false);}
