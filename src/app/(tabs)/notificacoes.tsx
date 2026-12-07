import {useState} from 'react';
import {Text} from 'react-native';
import {useAuth} from '@/context/AuthProvider';
import {Empty,Feedback,RelationPerson,SocialScreen,usePrivateList,useRelations} from '@/components/SocialUI';
import {GhostButton} from '@/components/ui';
import {interactionEvents} from '@/lib/interactions';
import {T} from '@/theme';
export default function Notificacoes(){
 const uid=useAuth().user?.uid??'';
 const likes=useRelations('likes',uid),requests=useRelations('requests',uid),blocks=usePrivateList('blocks',uid);
 const [page,setPage]=useState(20);
 const rows=blocks.loading||blocks.error?[]:interactionEvents(uid,likes.received,requests.received,requests.sent,blocks.ids);
 return <SocialScreen title="Notificações" icon="bell">
 <Feedback loading={likes.loading||requests.loading||blocks.loading} error={likes.error||requests.error||blocks.error} retry={()=>{likes.retry();requests.retry();blocks.retry();}}/>
 {!likes.loading&&!requests.loading&&!blocks.loading&&!likes.error&&!requests.error&&!blocks.error&&!rows.length?<Empty icon="bell" text="Nenhuma notificação" detail="Curtidas e solicitações recebidas aparecem aqui."/>:null}
 {rows.slice(0,page).map(x=><RelationPerson uid={x.other} key={x.key}><Text style={T.body}>{x.message}</Text>{x.time>0?<Text style={T.small}>{new Date(x.time).toLocaleString('pt-BR')}</Text>:null}</RelationPerson>)}
 {rows.length>page?<GhostButton title="Mostrar mais" onPress={()=>setPage(v=>v+20)}/>:null}
 </SocialScreen>;
}
