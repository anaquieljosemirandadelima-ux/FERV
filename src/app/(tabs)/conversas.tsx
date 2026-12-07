import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'expo-router';
import {watchAllPreferences,type Preferences} from '@/lib/chat';
import {Text,View} from 'react-native';
import {useAuth} from '@/context/AuthProvider';
import {Chip,GhostButton,Notice,PrimaryButton} from '@/components/ui';
import {Empty,Feedback,RelationPerson,SocialScreen,usePrivateList,useRelations} from '@/components/SocialUI';
import {cancelRequest,respond} from '@/lib/social';
import {acceptedContacts,latestFirst,otherParty,requestTime,visibleRelations} from '@/lib/interactions';
import {PersonActions} from '@/components/PersonActions';
import {friendlyError} from '@/lib/errors';
import {T} from '@/theme';
export default function Conversas(){
 const uid=useAuth().user?.uid??'',router=useRouter();
 const [prefs,setPrefs]=useState<Record<string,Preferences>>({}),[archived,setArchived]=useState(false);
 useEffect(()=>{setPrefs({});if(!uid)return;return watchAllPreferences(uid,setPrefs,()=>{});},[uid]);
 const [tab,setTab]=useState<'accepted'|'incoming'|'outgoing'|'declined'>('accepted'),[error,setError]=useState<string|null>(null),[busy,setBusy]=useState(false),[page,setPage]=useState(20),lock=useRef(false);
 const rel=useRelations('requests',uid),blocks=usePrivateList('blocks',uid),favorites=usePrivateList('favorites',uid);
 const sent=visibleRelations(uid,rel.sent,blocks.ids),received=visibleRelations(uid,rel.received,blocks.ids);
 const rows=blocks.loading||blocks.error?[]:tab==='accepted'?acceptedContacts(uid,[...sent,...received]).filter(r=>!!prefs[r.id]?.archived===archived):latestFirst(tab==='incoming'?received.filter(r=>r.status==='pending'):tab==='outgoing'?sent.filter(r=>r.status==='pending'):[...sent,...received].filter(r=>r.status==='declined'),requestTime);
 async function act(fn:()=>Promise<void>){if(lock.current||!uid)return;lock.current=true;setBusy(true);setError(null);try{await fn();}catch(e){setError(friendlyError(e));}finally{lock.current=false;setBusy(false);}}
 return <SocialScreen title="Conversas" icon="chat">
 <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{(['accepted','incoming','outgoing','declined'] as const).map(t=><Chip key={t} label={t==='accepted'?'Conversas':t==='incoming'?'Recebidas ('+received.filter(x=>x.status==='pending').length+')':t==='outgoing'?'Enviadas':'Recusadas'} on={t===tab} onPress={()=>{setTab(t);setPage(20);}}/>)}</View>
 <Feedback error={error||rel.error||blocks.error||favorites.error} loading={busy||rel.loading||blocks.loading||favorites.loading} retry={()=>{rel.retry();blocks.retry();favorites.retry();}}/>
 {tab==='accepted'?<View style={{flexDirection:'row',gap:8}}><Chip label="Ativas" on={!archived} onPress={()=>setArchived(false)}/><Chip label="Arquivadas" on={archived} onPress={()=>setArchived(true)}/></View>:null}
 {!rel.loading&&!blocks.loading&&!rel.error&&!blocks.error&&!rows.length?<Empty icon="chat" text={tab==='accepted'?'Nenhuma conversa':'Nenhuma solicitação'} detail="Encontre pessoas na aba Perto para iniciar um contato."/>:null}
 {rows.slice(0,page).map(row=><RelationPerson key={row.id} uid={otherParty(uid,row)} unavailable={tab==='outgoing'?<GhostButton title="Cancelar solicitação" onPress={()=>void act(()=>cancelRequest(row.id))}/>:undefined}>
 <Text style={T.small}>{row.status==='accepted'?'Aceita':row.status==='declined'?'Recusada':'Aguardando resposta'}</Text>
 {tab==='incoming'?<><PrimaryButton title="Aceitar" loading={busy} onPress={()=>void act(()=>respond(row.id,'accepted'))}/><GhostButton title="Recusar" onPress={()=>void act(()=>respond(row.id,'declined'))}/></>:null}
 {tab==='outgoing'?<GhostButton title="Cancelar solicitação" onPress={()=>void act(()=>cancelRequest(row.id))}/>:null}
 {tab==='accepted'?<PrimaryButton title="Abrir conversa" onPress={()=>router.push({pathname:'/chat/[id]',params:{id:row.id}})}/>:null}
 <PersonActions uid={uid} other={otherParty(uid,row)} favorite={favorites.ids.includes(otherParty(uid,row))} onBlocked={()=>blocks.retry()}/>
 </RelationPerson>)}
 {rows.length>page?<GhostButton title="Mostrar mais" onPress={()=>setPage(v=>v+20)}/>:null}
 </SocialScreen>;
}
