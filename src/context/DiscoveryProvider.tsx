import {acceptFix} from '@/lib/discovery';
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {AppState,Platform,Linking} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import {useAuth} from './AuthProvider';
import {auth} from '@/lib/firebase';
import {discoveryCell,disableDiscovery,enableDiscovery,readDiscovery} from '@/lib/social';
import {shouldWrite,UPDATE_INTERVAL} from '@/lib/discovery';
import {friendlyError} from '@/lib/errors';
type Context={place:string|null;autoStart:()=>void;hash:string|null;loading:boolean;busy:boolean;error:string|null;revision:number;pendingHide:boolean;locate:()=>Promise<void>;hide:()=>Promise<void>;retry:()=>void;settings:()=>void};
const DiscoveryCtx=createContext<Context|null>(null);
async function position(){
 // Precisão: escuta o GPS por até 10 s e fica com a leitura mais precisa; para antes se chegar a 15 m.
 // (Uma leitura única costuma vir da rede de celular, com erro de centenas de metros.)
 if(Platform.OS==='web')return Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Highest});
 return new Promise<Location.LocationObject>((resolve,reject)=>{
  let best:Location.LocationObject|null=null,done=false,sub:Location.LocationSubscription|null=null;
  const fail=()=>new Error('Não foi possível obter a localização. Ative o GPS e tente novamente.');
  const finish=()=>{if(done)return;done=true;clearTimeout(soft);clearTimeout(hard);sub?.remove();if(best)resolve(best);else reject(fail());};
  // Aos 10 s só aceita se já tiver uma leitura de GPS boa (até 50 m); senão espera até 25 s pela melhor.
  const soft=setTimeout(()=>{if(best&&(best.coords.accuracy??9999)<=50)finish();},10000),hard=setTimeout(finish,25000);
  void Location.watchPositionAsync({accuracy:Location.Accuracy.BestForNavigation,timeInterval:1000,distanceInterval:0},loc=>{
   if(done)return;const acc=loc.coords.accuracy??9999;
   if(!best||acc<(best.coords.accuracy??9999))best=loc;
   if(acc<=15)finish();
  }).then(s=>{if(done)s.remove();else sub=s;},e=>{if(done)return;done=true;clearTimeout(soft);clearTimeout(hard);reject(e);});
 });
}
async function describePlace(latitude:number,longitude:number){
 // Nome da cidade só para exibir no aparelho; nunca é enviado ao servidor.
 if(Platform.OS==='web')return null;
 try{const [a]=await Location.reverseGeocodeAsync({latitude,longitude});if(!a)return null;const city=a.city||a.subregion||a.district;const uf=a.region&&a.region.length<=3?a.region:(a.region||'');return city?(uf?city+' – '+uf:city):null;}catch{return null;}
}
export function DiscoveryProvider({children}:{children:ReactNode}){
 const {user,profile}=useAuth(),uid=user?.uid??'',visible=profile?.visible===true;
 const [place,setPlace]=useState<string|null>(null),[hash,setHash]=useState<string|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[revision,setRevision]=useState(0),[retryCount,setRetry]=useState(0),[pendingHide,setPendingHide]=useState(false);
 const current=useRef<string|null>(null),lastAccuracy=useRef(9999),lastWrite=useRef(0),generation=useRef(0),lock=useRef(false),queue=useRef<Promise<void>>(Promise.resolve());
 const hideKey='ferv:discovery-off:'+uid;
 const active=(g:number)=>g===generation.current&&auth().currentUser?.uid===uid&&visible;
 function saveHash(h:string|null){current.current=h;setHash(h);}
 useEffect(()=>{
  const g=++generation.current;saveHash(null);lastWrite.current=0;setError(null);setBusy(false);setPendingHide(false);lock.current=false;setLoading(true);
  if(!uid||!visible){setLoading(false);return;}
  // Esperar eventual escrita anterior antes de ler novamente.
  void queue.current.catch(()=>{}).then(async()=>{
   if(!active(g))return null;
   if(await AsyncStorage.getItem(hideKey)==='1'){
    if(!active(g))return null;
    setPendingHide(true);
    await disableDiscovery(uid);
    if(active(g))setPendingHide(false);
    return null;
   }
   return readDiscovery(uid);
  }).then(async h=>{
   if(!active(g))return;
   if(h){
    const p=await Location.getForegroundPermissionsAsync();
    if(!active(g))return;
    if(!p.granted){await AsyncStorage.setItem(hideKey,'1');if(!active(g))return;setPendingHide(true);await disableDiscovery(uid);if(active(g)){setPendingHide(false);setError('Permissão de localização revogada. Descoberta desativada.');}return;}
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
   if(current.current){await AsyncStorage.setItem(hideKey,'1');if(!active(g))return;saveHash(null);setPendingHide(true);await disableDiscovery(uid);if(active(g))setPendingHide(false);}
   if(active(g))throw new Error(p.canAskAgain?'Autorize a localização para ativar a descoberta.':'Permissão negada. Abra as configurações do aparelho para autorizar.');
   return;
  }
  if(Platform.OS!=='web'&&!await Location.hasServicesEnabledAsync())throw new Error('O GPS está desligado. Ative a localização do aparelho.');
  const pos=await position();
  void describePlace(pos.coords.latitude,pos.coords.longitude).then(p=>{if(p&&active(g))setPlace(p);});
  if(!active(g)||(!ask&&Platform.OS!=='web'&&AppState.currentState!=='active'))return;
  const coords:[number,number]=[pos.coords.latitude,pos.coords.longitude],next=discoveryCell(coords);
  // Leitura ruim (rede de celular, centenas de metros de erro) não substitui uma posição boa recente:
  // era isso que deixava a distância errada para as outras pessoas.
  const acc=pos.coords.accuracy??9999;
  if(!ask&&current.current&&!acceptFix(acc,lastAccuracy.current,Date.now()-lastWrite.current))return;
  // A busca de pessoas só é refeita quando o lugar muda (ou a pessoa pede); antes cada atualização de GPS
  // (a cada 60 s) refazia a busca e estourava o limite do servidor (6 buscas a cada 5 min).
  let moved=ask;
  if(shouldWrite(current.current,next,lastWrite.current)){
   if(ask){await AsyncStorage.removeItem(hideKey);if(!active(g))return;}
   const previous=current.current,saved=await enableDiscovery(uid,coords);
   if(!active(g))return;
   lastWrite.current=Date.now();lastAccuracy.current=acc;saveHash(saved);if(saved!==previous)moved=true;
  }
  if(active(g)){setPendingHide(false);if(moved)setRevision(x=>x+1);setError(null);}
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
 // Localização automática (sem botão): se a pessoa já autorizou e não desligou, ativa sozinha.
 const autoStart=()=>{if(!uid||!visible||loading||pendingHide||current.current||lock.current)return;void (async()=>{if(await AsyncStorage.getItem(hideKey)==='1')return;const p=await Location.getForegroundPermissionsAsync();if(!p.granted)return;await enqueue(g=>refresh(g,false),false);})().catch(()=>{});};
 useEffect(()=>{if(!loading&&!hash)autoStart();const sub=AppState.addEventListener('change',s=>{if(s==='active')autoStart();});return()=>sub.remove();},[uid,visible,loading,!!hash,pendingHide]);
 const locate=()=>{if(pendingHide)return Promise.resolve();return enqueue(g=>refresh(g,true),true);};
 const hide=async()=>{
  if(!uid||!visible)return;
  // Interromper atualizações pendentes e só depois apagar a descoberta.
  const g=++generation.current;lock.current=true;setBusy(true);setError(null);setPendingHide(true);saveHash(null);
  const job=queue.current.catch(()=>{}).then(async()=>{await AsyncStorage.setItem(hideKey,'1');if(active(g)){await disableDiscovery(uid);if(active(g))setPendingHide(false);}}).catch(e=>{if(active(g))setError('Não foi possível desativar no servidor. '+friendlyError(e));}).finally(()=>{if(g===generation.current){lock.current=false;setBusy(false);}});
  queue.current=job;await job;
 };
 return <DiscoveryCtx.Provider value={{place:visible&&hash?place:null,autoStart,hash:visible?hash:null,loading,busy,error,revision,pendingHide,locate,hide,retry:()=>setRetry(v=>v+1),settings:()=>{void Linking.openSettings().catch(()=>setError('Abra as configurações de localização do aparelho.'));}}}>{children}</DiscoveryCtx.Provider>;
}
export function useDiscovery(){const ctx=useContext(DiscoveryCtx);if(!ctx)throw new Error('DiscoveryProvider ausente');return ctx;}
