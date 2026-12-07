import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {AppState,Platform,Linking} from 'react-native';
import * as Location from 'expo-location';
import {useAuth} from './AuthProvider';
import {auth} from '@/lib/firebase';
import {discoveryCell,disableDiscovery,enableDiscovery,readDiscovery} from '@/lib/social';
import {shouldWrite,UPDATE_INTERVAL} from '@/lib/discovery';
import {friendlyError} from '@/lib/errors';
type Context={hash:string|null;loading:boolean;busy:boolean;error:string|null;revision:number;locate:()=>Promise<void>;hide:()=>Promise<void>;retry:()=>void;settings:()=>void};
const DiscoveryCtx=createContext<Context|null>(null);
async function position(){
 // A localização pode demorar indefinidamente com GPS desligado; dar saída recuperável.
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced}),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Não foi possível obter a localização. Ative o GPS e tente novamente.')),20000);})]);}
 finally{if(timer)clearTimeout(timer);}
}
export function DiscoveryProvider({children}:{children:ReactNode}){
 const {user,profile}=useAuth(),uid=user?.uid??'',visible=profile?.visible===true;
 const [hash,setHash]=useState<string|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[revision,setRevision]=useState(0),[retryCount,setRetry]=useState(0);
 const current=useRef<string|null>(null),lastWrite=useRef(0),generation=useRef(0),lock=useRef(false),queue=useRef<Promise<void>>(Promise.resolve());
 const active=(g:number)=>g===generation.current&&auth().currentUser?.uid===uid&&visible;
 function saveHash(h:string|null){current.current=h;setHash(h);}
 useEffect(()=>{
  const g=++generation.current;saveHash(null);lastWrite.current=0;setError(null);setBusy(false);lock.current=false;setLoading(true);
  if(!uid||!visible){setLoading(false);return;}
  // Esperar eventual escrita anterior antes de ler novamente.
  void queue.current.catch(()=>{}).then(()=>readDiscovery(uid)).then(async h=>{
   if(!active(g))return;
   if(h){
    const p=await Location.getForegroundPermissionsAsync();
    if(!active(g))return;
    if(!p.granted){await disableDiscovery(uid);if(active(g))setError('Permissão de localização revogada. Descoberta desativada.');return;}
   }
   if(active(g))saveHash(h);
  }).catch(e=>{if(active(g))setError(friendlyError(e));}).finally(()=>{if(active(g))setLoading(false);});
  return()=>{++generation.current;};
 },[uid,visible,retryCount]);
 async function refresh(g:number,ask:boolean){
  if(!active(g))return;
  const p=ask?await Location.requestForegroundPermissionsAsync():await Location.getForegroundPermissionsAsync();
  if(!active(g))return;
  if(!p.granted){
   if(current.current){await disableDiscovery(uid);if(active(g))saveHash(null);}
   if(active(g))throw new Error(p.canAskAgain?'Autorize a localização para ativar a descoberta.':'Permissão negada. Abra as configurações do aparelho para autorizar.');
   return;
  }
  if(Platform.OS!=='web'&&!await Location.hasServicesEnabledAsync())throw new Error('O GPS está desligado. Ative a localização do aparelho.');
  const pos=await position();
  if(!active(g)||(!ask&&AppState.currentState!=='active'))return;
  const coords:[number,number]=[pos.coords.latitude,pos.coords.longitude],next=discoveryCell(coords);
  if(shouldWrite(current.current,next,lastWrite.current)){
   const saved=await enableDiscovery(uid,coords);
   if(!active(g))return;
   lastWrite.current=Date.now();saveHash(saved);
  }
  if(active(g)){setRevision(x=>x+1);setError(null);}
 }
 function enqueue(fn:(g:number)=>Promise<void>,manual:boolean){
  if(!uid||!visible||lock.current)return Promise.resolve();
  const g=generation.current;lock.current=true;if(manual)setBusy(true);
  const job=queue.current.catch(()=>{}).then(async()=>{if(active(g))await fn(g);}).catch(e=>{if(active(g))setError(friendlyError(e));}).finally(()=>{if(g===generation.current){lock.current=false;setBusy(false);}});
  queue.current=job;return job;
 }
 useEffect(()=>{
  if(!uid||!visible||!hash||loading)return;
  const tick=()=>{if(AppState.currentState==='active'||Platform.OS==='web')void enqueue(g=>refresh(g,false),false);};
  tick();
  const timer=setInterval(tick,UPDATE_INTERVAL);
  const sub=AppState.addEventListener('change',s=>{if(s==='active')tick();});
  return()=>{clearInterval(timer);sub.remove();};
 },[uid,visible,!!hash,loading]);
 const locate=()=>enqueue(g=>refresh(g,true),true);
 const hide=async()=>{
  if(!uid||!visible)return;
  // Interromper atualizações pendentes e só depois apagar a descoberta.
  const g=++generation.current;lock.current=true;setBusy(true);setError(null);saveHash(null);
  const job=queue.current.catch(()=>{}).then(async()=>{if(active(g))await disableDiscovery(uid);}).catch(e=>{if(active(g))setError('Não foi possível desativar no servidor. '+friendlyError(e));}).finally(()=>{if(g===generation.current){lock.current=false;setBusy(false);}});
  queue.current=job;await job;
 };
 return <DiscoveryCtx.Provider value={{hash:visible?hash:null,loading,busy,error,revision,locate,hide,retry:()=>setRetry(v=>v+1),settings:()=>{void Linking.openSettings().catch(()=>setError('Abra as configurações de localização do aparelho.'));}}}>{children}</DiscoveryCtx.Provider>;
}
export function useDiscovery(){const ctx=useContext(DiscoveryCtx);if(!ctx)throw new Error('DiscoveryProvider ausente');return ctx;}
