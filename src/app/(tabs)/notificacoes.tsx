import {useNotificationState} from '@/context/NotificationProvider';
import {useRouter} from 'expo-router';
import {useState} from 'react';
import {Text} from 'react-native';
import {Empty,Feedback,RelationPerson,SocialScreen} from '@/components/SocialUI';
import {GhostButton} from '@/components/ui';
import {friendlyError} from '@/lib/errors';
import {T} from '@/theme';
export default function Notificacoes(){
 const router=useRouter(),state=useNotificationState();
 const [page,setPage]=useState(20),[unreadOnly,setUnreadOnly]=useState(false),[error,setError]=useState('');
 const shown=unreadOnly?state.events.filter(x=>!state.isRead(x)):state.events;
 return <SocialScreen title="Notificações" icon="bell">
 <GhostButton title={unreadOnly?'Todas as notificações':'Não lidas ('+state.unread+')'} onPress={()=>{setUnreadOnly(v=>!v);setPage(20);}}/>
 <GhostButton title="Marcar todas como lidas" onPress={()=>void state.markAll().catch(e=>setError(friendlyError(e)))}/>
 <Feedback loading={state.loading} error={error||state.error} retry={state.retry}/>
 {!state.loading&&!state.error&&!shown.length?<Empty icon="bell" text={unreadOnly?'Nenhuma notificação não lida':'Nenhuma notificação'} detail="Suas atividades aparecem aqui."/>:null}
 {shown.slice(0,page).map(x=><RelationPerson uid={x.other} key={x.key}><Text style={T.body}>{state.isRead(x)?'':'• '}{x.message}</Text>{!state.isRead(x)?<GhostButton title="Marcar como lida" onPress={()=>void state.mark([x.key]).catch(e=>setError(friendlyError(e)))}/>:null}{x.requestId?<GhostButton title="Abrir conversa" onPress={()=>{void state.mark([x.key]).catch(()=>{});router.push({pathname:'/chat/[id]',params:{id:x.requestId!}});}}/>:null}{x.time>0?<Text style={T.small}>{new Date(x.time).toLocaleString('pt-BR')}</Text>:null}</RelationPerson>)}
 {shown.length>page?<GhostButton title="Mostrar mais" onPress={()=>setPage(v=>v+20)}/>:null}
 </SocialScreen>;
}
