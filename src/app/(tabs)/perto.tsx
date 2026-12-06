import { useEffect,useRef,useState } from 'react';
import { AppState,Text,View } from 'react-native';
import * as Location from 'expo-location';
import { useAuth } from '@/context/AuthProvider';
import { Chip,Field,GhostButton,Notice,PrimaryButton } from '@/components/ui';
import { Empty,Feedback,PersonCard,SocialScreen,usePrivateList,useRelations } from '@/components/SocialUI';
import { coarseDistance,discoveryCell,disableDiscovery,RADII,enableDiscovery,findNearby,readDiscovery,removeLike,sendRequest,sendLike,type Nearby } from '@/lib/social';
import { friendlyError } from '@/lib/errors';
import { T } from '@/theme';
import { PersonActions } from '@/components/PersonActions';
export default function Perto(){
 const {user,profile}=useAuth();const uid=user?.uid??'';
 const [hash,setHash]=useState<string|null>(null),[radius,setRadius]=useState<number>(25),[search,setSearch]=useState(''),[rows,setRows]=useState<Nearby[]>([]),[error,setError]=useState<string|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[rev,refresh]=useState(0),[loaded,setLoaded]=useState(false);
 const likes=useRelations('likes',uid),requests=useRelations('requests',uid);
 const favorites=usePrivateList('favorites',uid),blocks=usePrivateList('blocks',uid);
 const operation=useRef<Promise<void>>(Promise.resolve()),busyRef=useRef(false),currentHash=useRef<string|null>(null),lastWrite=useRef(0);
 const enabled=!!hash&&profile?.visible===true;
 useEffect(()=>{currentHash.current=hash;},[hash]);
 useEffect(()=>{let active=true;setHash(null);setRows([]);setLoaded(false);setLoading(true);setError(null);if(!uid){setLoading(false);return;}
 void readDiscovery(uid).then(h=>{if(active){setHash(h);setLoaded(true);}}).catch(e=>{if(active)setError(friendlyError(e));}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[uid,profile?.visible]);
 useEffect(()=>{let active=true;setRows([]);if(!uid||!hash||!profile?.visible)return;setLoading(true);setError(null);void findNearby(uid,hash,radius).then(v=>{if(active)setRows(v);}).catch(e=>{if(active)setError(friendlyError(e));}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[uid,hash,radius,rev,profile?.visible]);
 // Atualiza somente em primeiro plano, após consentimento, e evita gravações repetidas.
 useEffect(()=>{
  if(!uid||!enabled)return;
  let active=true;let running=false;
  const tick=()=>{
   if(!active||running||busyRef.current||AppState.currentState!=='active')return;
   running=true;
   operation.current=operation.current.catch(()=>{}).then(async()=>{
    if(!active||busyRef.current)return;
    try{
     const permission=await Location.getForegroundPermissionsAsync();
     if(!active||busyRef.current)return;
     if(!permission.granted){await disableDiscovery(uid);if(active){setHash(null);setRows([]);setError('Permissão de localização revogada.');}return;}
     const pos=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});
     if(!active||busyRef.current||AppState.currentState!=='active')return;
     const coords:[number,number]=[pos.coords.latitude,pos.coords.longitude],next=discoveryCell(coords);
     if(next!==currentHash.current||Date.now()-lastWrite.current>=3600000){
      const saved=await enableDiscovery(uid,coords);lastWrite.current=Date.now();currentHash.current=saved;
      if(active)setHash(saved);
     }
     if(active)refresh(x=>x+1);
    }catch(e){if(active)setError(friendlyError(e));}
   }).finally(()=>{running=false;});
  };
  const timer=setInterval(tick,300000);
  const state=AppState.addEventListener('change',s=>{if(s==='active')tick();});
  tick();
  return()=>{active=false;clearInterval(timer);state.remove();};
 },[uid,enabled]);
 async function act(fn:()=>Promise<void>){if(!uid||busyRef.current)return;busyRef.current=true;setBusy(true);setError(null);try{await operation.current.catch(()=>{});await fn();}catch(e){setError(friendlyError(e));}finally{busyRef.current=false;setBusy(false);}}
 async function locate(){await act(async()=>{if(!profile?.visible)throw new Error('Ative a visibilidade no seu perfil.');const p=await Location.requestForegroundPermissionsAsync();if(!p.granted)throw new Error('Autorize a localização nas configurações do aparelho.');const pos=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});const h=await enableDiscovery(uid,[pos.coords.latitude,pos.coords.longitude]);currentHash.current=h;lastWrite.current=Date.now();setHash(h);setLoaded(true);refresh(x=>x+1);});}
 async function hide(){await act(async()=>{await disableDiscovery(uid);currentHash.current=null;setHash(null);setRows([]);setLoading(false);});}
 const filtered=rows.filter(x=>profile?.visible&&!blocks.ids.includes(x.uid)&&x.profile.displayName.toLowerCase().includes(search.trim().toLowerCase()));
 return <SocialScreen title="Perto" icon="pin">
 <Notice>Ao ativar, sua área aproximada fica disponível para contas cadastradas. Não enviamos coordenadas exatas. Desative quando quiser.</Notice>
 <PrimaryButton title={hash?'Atualizar localização':'Ativar descoberta'} loading={busy} disabled={!profile?.visible||loading&&!loaded} onPress={()=>void locate()}/>
 {hash?<><GhostButton title="Desativar descoberta" onPress={()=>void hide()}/><Text style={T.label}>Raio aproximado</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{RADII.map(km=><Chip key={km} label={km+' km'} on={radius===km} onPress={()=>setRadius(km)}/>)}</View><Field label="Buscar pelo nome" value={search} onChangeText={setSearch}/><GhostButton title="Atualizar resultados" onPress={()=>refresh(x=>x+1)}/></>:null}
 <Feedback loading={loading} error={error||likes.error||requests.error||favorites.error||blocks.error}/>
 {!hash&&!loading&&loaded?<Empty icon="pin" text="Descoberta desativada" detail="Ative para encontrar pessoas reais na sua região."/>:null}
 {hash&&!loading&&!error&&!filtered.length?<Empty icon="users" text="Nenhum perfil encontrado" detail="Amplie o raio ou tente novamente depois."/>:null}
 {filtered.map(({uid:id,profile,km})=>{const liked=likes.sent.some(x=>x.to===id);const req=requests.sent.find(x=>x.to===id)||requests.received.find(x=>x.from===id);return <PersonCard key={id} profile={profile} detail={coarseDistance(km)}><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><Chip label={liked?'Curtido':'Curtir'} on={liked} onPress={()=>void act(()=>liked?removeLike(uid,id):sendLike(uid,id))}/>{req?<Text style={T.small}>{req.status==='pending'?'Solicitação pendente':req.status==='accepted'?'Solicitação aceita':'Solicitação recusada'}</Text>:<Chip label="Solicitar conversa" on={false} onPress={()=>void act(()=>sendRequest(uid,id))}/>}</View><PersonActions uid={uid} other={id} favorite={favorites.ids.includes(id)} onBlocked={()=>setRows(old=>old.filter(x=>x.uid!==id))}/></PersonCard>;})}
 </SocialScreen>;
}
