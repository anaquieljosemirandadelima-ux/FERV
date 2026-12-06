import { Text } from 'react-native';
import { useAuth } from '@/context/AuthProvider';
import { Empty,Feedback,RelationPerson,SocialScreen,useRelations } from '@/components/SocialUI';
import { T } from '@/theme';
export default function Notificacoes(){
 const uid=useAuth().user?.uid??'';
 const likes=useRelations('likes',uid),requests=useRelations('requests',uid);
 const rows=[...likes.received.map(x=>({...x,key:'like:'+x.id,other:x.from,message:'Curtiu seu perfil'})),...requests.received.filter(x=>x.status==='pending').map(x=>({...x,key:'request:'+x.id,other:x.from,message:'Enviou uma solicitação de conversa'})),...requests.sent.filter(x=>x.status==='accepted').map(x=>({...x,key:'accepted:'+x.id,other:x.to,message:'Aceitou sua solicitação'}))].sort((a,b)=>(b.createdAt?.toMillis?.()??0)-(a.createdAt?.toMillis?.()??0));
 return <SocialScreen title="Notificações" icon="bell">
 <Feedback loading={likes.loading||requests.loading} error={likes.error||requests.error} retry={()=>{likes.retry();requests.retry();}}/>
 {!likes.loading&&!requests.loading&&!likes.error&&!requests.error&&!rows.length?<Empty icon="bell" text="Nenhuma notificação" detail="Curtidas e solicitações recebidas aparecem aqui."/>:null}
 {rows.map(x=><RelationPerson uid={x.other} key={x.key}><Text style={T.body}>{x.message}</Text></RelationPerson>)}
 </SocialScreen>;
}
