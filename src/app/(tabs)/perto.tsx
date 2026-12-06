import { useEffect,useState } from 'react';
import { Text,View } from 'react-native';
import * as Location from 'expo-location';
import { useAuth } from '@/context/AuthProvider';
import { Chip,Field,GhostButton,Notice,PrimaryButton } from '@/components/ui';
import { Empty,Feedback,PersonCard,SocialScreen,useRelations } from '@/components/SocialUI';
import { coarseDistance,disableDiscovery,RADII,enableDiscovery,findNearby,readDiscovery,removeLike,sendRequest,sendLike,type Nearby } from '@/lib/social';
import { friendlyError } from '@/lib/errors';
import { T } from '@/theme';
export default function Perto(){
 const uid=useAuth().user?.uid??'';
 const [hash,setHash]=useState<string|null>(null),[radius,setRadius]=useState<number>(25),[search,setSearch]=useState(''),[rows,setRows]=useState<Nearby[]>([]),[error,setError]=useState<string|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[rev,refresh]=useState(0),[loaded,setLoaded]=useState(false);
 const likes=useRelations('likes',uid),requests=useRelations('requests',uid);
 useEffect(()=>{let active=true;setHash(null);setRows([]);setLoaded(false);setLoading(true);setError(null);if(!uid){setLoading(false);return;}
 void readDiscovery(uid).then(h=>{if(active){setHash(h);setLoaded(true);}}).catch(e=>{if(active)setError(friendlyError(e));}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[uid]);
 useEffect(()=>{let active=true;setRows([]);if(!uid||!hash)return;setLoading(true);setError(null);void findNearby(uid,hash,radius).then(v=>{if(active)setRows(v);}).catch(e=>{if(active)setError(friendlyError(e));}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[uid,hash,radius,rev]);
 async function act(fn:()=>Promise<void>){if(!uid||busy)return;setBusy(true);setError(null);try{await fn();}catch(e){setError(friendlyError(e));}finally{setBusy(false);}}
 async function locate(){await act(async()=>{const p=await Location.requestForegroundPermissionsAsync();if(!p.granted)throw new Error('Autorize a localização nas configurações do aparelho.');const pos=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});setHash(await enableDiscovery(uid,[pos.coords.latitude,pos.coords.longitude]));setLoaded(true);refresh(x=>x+1);});}
 async function hide(){await act(async()=>{await disableDiscovery(uid);setHash(null);setRows([]);setLoading(false);});}
 const filtered=rows.filter(x=>x.profile.displayName.toLowerCase().includes(search.trim().toLowerCase()));
 return <SocialScreen title="Perto" icon="pin">
 <Notice>Ao ativar, sua área aproximada fica disponível para contas cadastradas. Não enviamos coordenadas exatas. Desative quando quiser.</Notice>
 <PrimaryButton title={hash?'Atualizar localização':'Ativar descoberta'} loading={busy} onPress={()=>void locate()}/>
 {hash?<><GhostButton title="Desativar descoberta" onPress={()=>void hide()}/><Text style={T.label}>Raio aproximado</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{RADII.map(km=><Chip key={km} label={km+' km'} on={radius===km} onPress={()=>setRadius(km)}/>)}</View><Field label="Buscar pelo nome" value={search} onChangeText={setSearch}/><GhostButton title="Atualizar resultados" onPress={()=>refresh(x=>x+1)}/></>:null}
 <Feedback loading={loading} error={error||likes.error||requests.error}/>
 {!hash&&!loading&&loaded?<Empty icon="pin" text="Descoberta desativada" detail="Ative para encontrar pessoas reais na sua região."/>:null}
 {hash&&!loading&&!error&&!filtered.length?<Empty icon="users" text="Nenhum perfil encontrado" detail="Amplie o raio ou tente novamente depois."/>:null}
 {filtered.map(({uid:id,profile,km})=>{const liked=likes.sent.some(x=>x.to===id);const req=requests.sent.find(x=>x.to===id)||requests.received.find(x=>x.from===id);return <PersonCard key={id} profile={profile} detail={coarseDistance(km)}><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><Chip label={liked?'Curtido':'Curtir'} on={liked} onPress={()=>void act(()=>liked?removeLike(uid,id):sendLike(uid,id))}/>{req?<Text style={T.small}>{req.status==='pending'?'Solicitação pendente':req.status==='accepted'?'Solicitação aceita':'Solicitação recusada'}</Text>:<Chip label="Solicitar conversa" on={false} onPress={()=>void act(()=>sendRequest(uid,id))}/>}</View></PersonCard>;})}
 </SocialScreen>;
}
