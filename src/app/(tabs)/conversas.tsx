import { useState } from 'react';
import { Text,View } from 'react-native';
import { useAuth } from '@/context/AuthProvider';
import { Chip,GhostButton,Notice,PrimaryButton } from '@/components/ui';
import { Empty,Feedback,RelationPerson,SocialScreen,useRelations } from '@/components/SocialUI';
import { cancelRequest,respond } from '@/lib/social';
import { friendlyError } from '@/lib/errors';
import { T } from '@/theme';
export default function Conversas(){
 const uid=useAuth().user?.uid??'';
 const [tab,setTab]=useState<'accepted'|'incoming'|'outgoing'>('incoming'),[error,setError]=useState<string|null>(null),[busy,setBusy]=useState(false);
 const rel=useRelations('requests',uid);
 const rows=tab==='accepted'?[...rel.sent,...rel.received].filter(r=>r.status==='accepted'):tab==='incoming'?rel.received.filter(r=>r.status!=='accepted'):rel.sent.filter(r=>r.status!=='accepted');
 async function act(fn:()=>Promise<void>){if(busy||!uid)return;setBusy(true);setError(null);try{await fn();}catch(e){setError(friendlyError(e));}finally{setBusy(false);}}
 return <SocialScreen title="Conversas" icon="chat">
 <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{(['accepted','incoming','outgoing'] as const).map(t=><Chip key={t} label={t==='accepted'?'Aceitas':t==='incoming'?'Recebidas':'Enviadas'} on={t===tab} onPress={()=>setTab(t)}/>)}</View>
 <Feedback error={error||rel.error} loading={busy||rel.loading} retry={rel.retry}/>
 {tab==='accepted'?<Notice>Solicitações aceitas. O envio de mensagens será habilitado após a validação da criptografia de ponta a ponta.</Notice>:null}
 {!rel.loading&&!rel.error&&!rows.length?<Empty icon="chat" text="Nenhuma solicitação" detail="Encontre pessoas na aba Perto para iniciar um contato."/>:null}
 {rows.map(row=><RelationPerson key={row.id} uid={row.from===uid?row.to:row.from}>
 <Text style={T.small}>{row.status==='accepted'?'Aceita':row.status==='declined'?'Recusada':'Aguardando resposta'}</Text>
 {tab==='incoming'&&row.status==='pending'?<><PrimaryButton title="Aceitar" loading={busy} onPress={()=>void act(()=>respond(row.id,'accepted'))}/><GhostButton title="Recusar" onPress={()=>void act(()=>respond(row.id,'declined'))}/></>:null}
 {tab==='outgoing'&&row.status==='pending'?<GhostButton title="Cancelar solicitação" onPress={()=>void act(()=>cancelRequest(row.id))}/>:null}
 </RelationPerson>)}
 </SocialScreen>;
}
