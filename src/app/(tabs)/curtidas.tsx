import {useRef,useState} from 'react';
import {View} from 'react-native';
import {useAuth} from '@/context/AuthProvider';
import {Chip,GhostButton} from '@/components/ui';
import {Empty,Feedback,RelationPerson,SocialScreen,usePrivateList,useRelations} from '@/components/SocialUI';
import {mutual,removeLike,sendLike,setPrivateItem} from '@/lib/social';
import {visibleRelations,otherParty,latestFirst} from '@/lib/interactions';
import {friendlyError} from '@/lib/errors';
import {PersonActions} from '@/components/PersonActions';
export default function Curtidas(){
 const uid=useAuth().user?.uid??'';
 const [tab,setTab]=useState<'received'|'sent'|'mutual'|'favorites'>('received'),[error,setError]=useState<string|null>(null),[busy,setBusy]=useState(false),[page,setPage]=useState(20);
 const rel=useRelations('likes',uid),favorites=usePrivateList('favorites',uid),blocks=usePrivateList('blocks',uid),lock=useRef(false);
 const rows=blocks.loading||blocks.error?[]:latestFirst(visibleRelations(uid,tab==='received'?rel.received:tab==='sent'?rel.sent:tab==='mutual'?mutual(rel.sent,rel.received):favorites.ids.map(id=>({id,from:uid,to:id})),blocks.ids));
 async function act(fn:()=>Promise<void>){if(lock.current||!uid)return;lock.current=true;setBusy(true);setError(null);try{await fn();}catch(e){setError(friendlyError(e));}finally{lock.current=false;setBusy(false);}}
 return <SocialScreen title="Curtidas" icon="heart">
 <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{(['received','sent','mutual','favorites'] as const).map(t=><Chip key={t} label={t==='received'?'Recebidas':t==='sent'?'Enviadas':t==='mutual'?'Mútuas':'Favoritos'} on={t===tab} onPress={()=>{setTab(t);setPage(20);}}/>)}</View>
 <Feedback loading={busy||rel.loading||favorites.loading||blocks.loading} error={error||rel.error||favorites.error||blocks.error} retry={()=>{rel.retry();favorites.retry();blocks.retry();}}/>
 {!rel.loading&&!favorites.loading&&!blocks.loading&&!rel.error&&!blocks.error&&!favorites.error&&!rows.length?<Empty icon="heart" text={tab==='favorites'?'Nenhum favorito':'Nenhuma curtida'} detail="Suas interações aparecem aqui."/>:null}
 {rows.slice(0,page).map(row=>{const id=otherParty(uid,row),liked=rel.sent.some(x=>x.to===id);
 const remove=tab==='favorites'?<GhostButton title="Remover favorito" onPress={()=>void act(()=>setPrivateItem('favorites',uid,id,false))}/>:tab==='sent'?<GhostButton title="Remover curtida" onPress={()=>void act(()=>removeLike(uid,id))}/>:undefined;
 return <RelationPerson key={row.id} uid={id} unavailable={remove}><GhostButton title={liked?'Remover curtida':'Curtir de volta'} onPress={()=>void act(()=>liked?removeLike(uid,id):sendLike(uid,id))}/><PersonActions uid={uid} other={id} favorite={favorites.ids.includes(id)} onBlocked={()=>{blocks.retry();}}/></RelationPerson>;})}
 {rows.length>page?<GhostButton title="Mostrar mais" onPress={()=>setPage(v=>v+20)}/>:null}
 </SocialScreen>;
}
