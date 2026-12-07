import {useEffect,useRef,useState} from 'react';
import {Text,View,Platform} from 'react-native';
import {useAuth} from '@/context/AuthProvider';
import {useDiscovery} from '@/context/DiscoveryProvider';
import {Chip,Field,GhostButton,Notice,PrimaryButton} from '@/components/ui';
import {Empty,Feedback,PersonCard,SocialScreen,usePrivateList,useRelations} from '@/components/SocialUI';
import {coarseDistance,RADII,findNearby,removeLike,sendRequest,sendLike,type Nearby} from '@/lib/social';
import {DEFAULT_FILTERS,filterNearby,type NearbyFilters} from '@/lib/discovery';
import {BODY_TYPES,LOOKING_FOR,STYLES} from '@/lib/profile';
import {friendlyError} from '@/lib/errors';
import {T} from '@/theme';
import {PersonActions} from '@/components/PersonActions';
export default function Perto(){
 const {user,profile}=useAuth(),uid=user?.uid??'';
 const discovery=useDiscovery(),{hash}=discovery;
 const [radius,setRadius]=useState<number>(25),[filters,setFilters]=useState<NearbyFilters>(DEFAULT_FILTERS),[showFilters,setShowFilters]=useState(false),[rows,setRows]=useState<Nearby[]>([]),[error,setError]=useState<string|null>(null),[loading,setLoading]=useState(false),[rev,refresh]=useState(0),[page,setPage]=useState(20);
 const likes=useRelations('likes',uid),requests=useRelations('requests',uid),favorites=usePrivateList('favorites',uid),blocks=usePrivateList('blocks',uid);
 const lock=useRef(false);
 useEffect(()=>{let active=true;setRows([]);setError(null);setPage(20);
 if(!uid||!hash||!profile?.visible){setLoading(false);return;}
 setLoading(true);void findNearby(uid,hash,radius).then(v=>{if(active)setRows(v);}).catch(e=>{if(active)setError(friendlyError(e));}).finally(()=>{if(active)setLoading(false);});
 return()=>{active=false;};
 },[uid,hash,radius,rev,discovery.revision,profile?.visible]);
 function change(p:Partial<NearbyFilters>){setFilters(f=>({...f,...p}));setPage(20);}
 async function act(fn:()=>Promise<void>){if(!uid||lock.current)return;lock.current=true;setError(null);try{await fn();}catch(e){setError(friendlyError(e));}finally{lock.current=false;}}
 const results=hash&&profile?.visible&&!blocks.loading&&!blocks.error?filterNearby(rows,filters,blocks.ids):[];
 const filtered=results.slice(0,page);
 return <SocialScreen title="Perto" icon="pin">
 <Notice>Ative para encontrar pessoas na sua região. O servidor usa a área aproximada para calcular faixas de distância; não enviamos coordenadas exatas nem exibimos a célula de outra pessoa. O GPS é atualizado automaticamente com o app aberto.</Notice>
 <PrimaryButton title={hash?'Atualizar localização':'Ativar descoberta'} loading={discovery.busy} disabled={!profile?.visible||discovery.loading||discovery.pendingHide} onPress={()=>void discovery.locate()}/>
 {discovery.pendingHide?<><Notice>A desativação ainda não foi confirmada pelo servidor. O GPS automático está interrompido.</Notice><GhostButton title="Concluir desativação" onPress={()=>void discovery.hide()}/></>:null}
 {discovery.error&&Platform.OS!=='web'?<GhostButton title="Configurações de localização" onPress={discovery.settings}/>:null}
 {hash?<><GhostButton title="Desativar descoberta" onPress={()=>void discovery.hide()}/><Field label="Buscar pelo nome" value={filters.name} onChangeText={name=>change({name})}/><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{RADII.map(km=><Chip key={km} label={km+' km'} on={radius===km} onPress={()=>setRadius(km)}/>)}<Chip label="Filtros" on={showFilters} onPress={()=>setShowFilters(v=>!v)}/></View>
 {showFilters?<View style={{gap:10}}>
 <Text style={T.label}>Faixa etária</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{[[18,100],[18,25],[26,35],[36,45],[46,100]].map(([minAge,maxAge])=><Chip key={minAge+':'+maxAge} label={maxAge===100?(minAge===18?'Todas':'46+') :minAge+'–'+maxAge} on={filters.minAge===minAge&&filters.maxAge===maxAge} onPress={()=>change({minAge,maxAge})}/>)}</View>
 <Text style={T.label}>Procura</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{LOOKING_FOR.map(v=><Chip key={v} label={v} on={filters.lookingFor===v} onPress={()=>change({lookingFor:filters.lookingFor===v?null:v})}/>)}</View>
 <Text style={T.label}>Porte físico</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{BODY_TYPES.map(v=><Chip key={v} label={v} on={filters.body===v} onPress={()=>change({body:filters.body===v?null:v})}/>)}</View>
 <Text style={T.label}>Estilo</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{STYLES.map(v=><Chip key={v} label={v} on={filters.style===v} onPress={()=>change({style:filters.style===v?null:v})}/>)}</View>
 <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><Chip label="Com foto" on={filters.photoOnly} onPress={()=>change({photoOnly:!filters.photoOnly})}/><Chip label="Distância" on={filters.sort==='distance'} onPress={()=>change({sort:'distance'})}/><Chip label="Idade" on={filters.sort==='age'} onPress={()=>change({sort:'age'})}/></View>
 <GhostButton title="Limpar filtros" onPress={()=>{setFilters(DEFAULT_FILTERS);setRadius(25);setPage(20);}}/>
 </View>:null}
 <Text style={T.small}>{results.length} perfil(is) encontrado(s) nesta consulta • distância aproximada</Text></>:null}
 <Feedback loading={loading||discovery.loading||blocks.loading} error={discovery.error||error||likes.error||requests.error||favorites.error||blocks.error} retry={()=>{if(discovery.error)discovery.retry();else refresh(v=>v+1);}}/>
 {!hash&&!discovery.loading&&!discovery.error&&!discovery.pendingHide?<Empty icon="pin" text={profile?.visible?'Descoberta desativada':'Perfil oculto'} detail={profile?.visible?'Ative para encontrar pessoas reais na sua região.':'Ative a visibilidade do perfil para usar a descoberta.'}/>:null}
 {hash&&!loading&&!discovery.loading&&!error&&!blocks.loading&&!blocks.error&&!results.length?<Empty icon="users" text="Nenhum perfil encontrado" detail="Amplie o raio ou ajuste os filtros."/>:null}
 {filtered.map(({uid:id,profile,km})=>{const liked=likes.sent.some(x=>x.to===id);const req=requests.sent.find(x=>x.to===id)||requests.received.find(x=>x.from===id);return <PersonCard key={id} profile={profile} detail={coarseDistance(km)}><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><Chip label={liked?'Curtido':'Curtir'} on={liked} onPress={()=>void act(()=>liked?removeLike(uid,id):sendLike(uid,id))}/>{req?<Text style={T.small}>{req.status==='pending'?(req.to===uid?'Solicitação recebida':'Solicitação enviada'):req.status==='accepted'?'Solicitação aceita':'Solicitação recusada'}</Text>:<Chip label="Solicitar conversa" on={false} onPress={()=>void act(()=>sendRequest(uid,id))}/>}</View><PersonActions uid={uid} other={id} favorite={favorites.ids.includes(id)} onBlocked={()=>setRows(old=>old.filter(x=>x.uid!==id))}/></PersonCard>;})}
 {results.length>page?<GhostButton title="Mostrar mais pessoas" onPress={()=>setPage(v=>v+20)}/>:null}
 </SocialScreen>;
}
