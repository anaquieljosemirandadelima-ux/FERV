import { useState } from 'react';
import { View } from 'react-native';
import { useAuth } from '@/context/AuthProvider';
import { Chip,GhostButton } from '@/components/ui';
import { Empty,Feedback,RelationPerson,SocialScreen,useRelations } from '@/components/SocialUI';
import { mutual,removeLike,sendLike } from '@/lib/social';
import { friendlyError } from '@/lib/errors';
export default function Curtidas(){
 const uid=useAuth().user?.uid??'';
 const [tab,setTab]=useState<'received'|'sent'|'mutual'>('received'),[error,setError]=useState<string|null>(null),[busy,setBusy]=useState(false);
 const rel=useRelations('likes',uid);
 const rows=tab==='received'?rel.received:tab==='sent'?rel.sent:mutual(rel.sent,rel.received);
 async function toggle(id:string,liked:boolean){if(busy||!uid)return;setBusy(true);setError(null);try{await(liked?removeLike(uid,id):sendLike(uid,id));}catch(e){setError(friendlyError(e));}finally{setBusy(false);}}
 return <SocialScreen title="Curtidas" icon="heart">
 <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{(['received','sent','mutual'] as const).map(t=><Chip key={t} label={t==='received'?'Recebidas':t==='sent'?'Enviadas':'Mútuas'} on={t===tab} onPress={()=>setTab(t)}/>)}</View>
 <Feedback loading={busy||rel.loading} error={error||rel.error} retry={rel.retry}/>
 {!rel.loading&&!rel.error&&!rows.length?<Empty icon="heart" text="Nenhuma curtida" detail="Suas interações aparecem aqui."/>:null}
 {rows.map(row=>{const id=tab==='received'?row.from:row.to;const liked=rel.sent.some(x=>x.to===id);return <RelationPerson key={row.id} uid={id}><GhostButton title={liked?'Remover curtida':'Curtir de volta'} onPress={()=>void toggle(id,liked)}/></RelationPerson>;})}
 </SocialScreen>;
}
