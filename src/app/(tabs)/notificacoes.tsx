import {useNotificationState} from '@/context/NotificationProvider';
import {useRouter} from 'expo-router';
import {useState} from 'react';
import {Text} from 'react-native';
import {useAuth} from '@/context/AuthProvider';
import {Empty,Feedback,RelationPerson,SocialScreen,usePrivateList,useRelations} from '@/components/SocialUI';
import {GhostButton} from '@/components/ui';
import {interactionEvents} from '@/lib/interactions';
import {T} from '@/theme';
export default function Notificacoes(){
 const uid=useAuth().user?.uid??'',router=useRouter();
 const likes=useRelations('likes',uid),requests=useRelations('requests',uid),blocks=usePrivateList('blocks',uid);
 const [page,setPage]=useState(20),[unreadOnly,setUnreadOnly]=useState(false),[error,setError]=useState('');
 const state=useNotificationState();
 const rows=blocks.loading||blocks.error?[]:[...interactionEvents(uid,likes.received,requests.received,requests.sent,blocks.ids),...state.activity].sort((a,b)=>b.time-a.time);
 const shown=unreadOnly?rows.filter(x=>!state.reads.includes(x.key)):rows;
 return <SocialScreen title="Notificações" icon="bell">
 <GhostButton title={unreadOnly?'Todas as notificações':'Não lidas ('+state.unread+')'} onPress={()=>setUnreadOnly(v=>!v)}/><GhostButton title="Marcar todas como lidas" onPress={()=>void state.mark(rows.map(x=>x.key)).catch(e=>setError(String(e)))}/>
 <Feedback loading={likes.loading||requests.loading||blocks.loading} error={error||likes.error||requests.error||blocks.error} retry={()=>{likes.retry();requests.retry();blocks.retry();}}/>
 {!likes.loading&&!requests.loading&&!blocks.loading&&!likes.error&&!requests.error&&!blocks.error&&!rows.length?<Empty icon="bell" text="Nenhuma notificação" detail="Curtidas e solicitações recebidas aparecem aqui."/>:null}
 {shown.slice(0,page).map(x=><RelationPerson uid={x.other} key={x.key}><Text style={T.body}>{state.reads.includes(x.key)?'':'• '}{x.message}</Text>{!state.reads.includes(x.key)?<GhostButton title="Marcar como lida" onPress={()=>void state.mark([x.key]).catch(e=>setError(String(e)))}/>:null}{'requestId' in x&&typeof x.requestId==='string'?<GhostButton title="Abrir conversa" onPress={()=>{void state.mark([x.key]);router.push({pathname:'/chat/[id]',params:{id:x.requestId as string}});}}/>:null}{x.time>0?<Text style={T.small}>{new Date(x.time).toLocaleString('pt-BR')}</Text>:null}</RelationPerson>)}
 {shown.length>page?<GhostButton title="Mostrar mais" onPress={()=>setPage(v=>v+20)}/>:null}
 </SocialScreen>;
}
