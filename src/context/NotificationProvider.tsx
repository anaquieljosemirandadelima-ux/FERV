import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {useRouter} from 'expo-router';
import {AppState} from 'react-native';
import {useAuth} from './AuthProvider';
import {usePrivateList,useRelations} from '@/components/SocialUI';
import {interactionEvents} from '@/lib/interactions';
import {markRead,watchReadEvents,presenceEnabled,updatePresence,watchActivity,type Activity} from '@/lib/notificationState';
import {pushEnabled,enablePush,listenPushRefresh,listenNotificationTap} from '@/lib/pushNative';
type Ctx={unread:number;reads:string[];activity:Activity[];mark:(keys:string[])=>Promise<void>};
const Context=createContext<Ctx>({unread:0,reads:[],activity:[],mark:async()=>{}});
export const useNotificationState=()=>useContext(Context);
export function NotificationProvider({children}:{children:ReactNode}){
 const {user,profile,status}=useAuth(),uid=status==='ready'?(user?.uid??''):'',router=useRouter();
 const likes=useRelations('likes',uid),requests=useRelations('requests',uid),blocks=usePrivateList('blocks',uid);
 const [reads,setReads]=useState<string[]>([]),[ready,setReady]=useState(false),[activity,setActivity]=useState<Activity[]>([]);
 useEffect(()=>{setActivity([]);if(!uid)return;return watchActivity(uid,setActivity,()=>setActivity([]));},[uid]);
 useEffect(()=>{if(!uid)return;return listenNotificationTap(()=>router.push('/(tabs)/notificacoes'));},[uid,router]);
 useEffect(()=>{setReady(false);setReads([]);if(!uid)return;return watchReadEvents(uid,v=>{setReads(v);setReady(true);},()=>setReady(false));},[uid]);
 useEffect(()=>{if(!uid)return;let live=true;
 const tick=()=>{if(AppState.currentState!=='active')return;void presenceEnabled(uid).then(on=>{if(live&&on&&profile?.visible)return updatePresence(uid,true);}).catch(()=>{});};
 const refresh=()=>{void pushEnabled(uid).then(on=>{if(live&&on)return enablePush(uid);}).catch(()=>{});};
 tick();refresh();const timer=setInterval(tick,60000),stop=listenPushRefresh(uid,()=>{});
 const sub=AppState.addEventListener('change',s=>{if(s==='active'){tick();refresh();}else void updatePresence(uid,false).catch(()=>{});});
 return()=>{live=false;clearInterval(timer);stop();sub.remove();};},[uid,profile?.visible]);
 const visible=blocks.loading||blocks.error?[]:activity.filter(a=>!blocks.ids.includes(a.other));
 const rows=ready&&!blocks.loading&&!blocks.error?[...interactionEvents(uid,likes.received,requests.received,requests.sent,blocks.ids),...visible]:[];
 return <Context.Provider value={{reads,activity:visible,unread:rows.filter(x=>!reads.includes(x.key)).length,mark:keys=>markRead(uid,keys)}}>{children}</Context.Provider>;
}
