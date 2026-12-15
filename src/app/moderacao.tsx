import {useEffect,useRef,useState} from 'react';
import {ScrollView,Text,View} from 'react-native';
import {useRouter} from 'expo-router';
import {useAuth} from '@/context/AuthProvider';
import {BackHeader,Chip,Field,GhostButton,Notice,PrimaryButton,Screen} from '@/components/ui';
import {isModerator,listReports,listPrivacy,reviewReport,type ReportRow,type PrivacyRow} from '@/lib/moderation';
import {friendlyError} from '@/lib/errors';
import { useTheme, makeStyles } from '@/theme';
import {Image} from 'expo-image';
import {decideVerification,listPendingVerifications,type PendingVerification} from '@/lib/verification';
import {readProfile} from '@/lib/social';
import {loadPhoto} from '@/lib/profilePhotos';
import type {PublicProfile} from '@/lib/profile';
const reasons:Record<string,string>={harassment:'Assédio',spam:'Spam',underage:'Suspeita de menor de idade',impersonation:'Falsidade ideológica',other:'Outro'};
const labels:Record<string,string>={pending:'Pendente',dismiss:'Arquivada',suspend:'Conta suspensa',reinstate:'Conta reativada'};
export default function Moderacao(){
  const { C, T } = useTheme(); const st = useSt();
 const router=useRouter(),uid=useAuth().user?.uid??'';
 const [allowed,setAllowed]=useState(false),[checking,setChecking]=useState(true),[tab,setTab]=useState<'reports'|'privacy'|'verify'>('reports'),[reports,setReports]=useState<ReportRow[]>([]),[privacy,setPrivacy]=useState<PrivacyRow[]>([]),[next,setNext]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[note,setNote]=useState(''),[choice,setChoice]=useState<{id:string;decision:'dismiss'|'suspend'|'reinstate'}|null>(null);
 const generation=useRef(0),lock=useRef(false);
 useEffect(()=>{let live=true;setAllowed(false);setChecking(true);void isModerator(uid).then(ok=>{if(live)setAllowed(ok);}).catch(()=>{}).finally(()=>{if(live)setChecking(false);});return()=>{live=false;};},[uid]);
 async function load(after:string|null,kind=tab){if(lock.current||kind==='verify')return;lock.current=true;setBusy(true);setError('');const g=generation.current;try{
  if(kind==='reports'){const r=await listReports(after);if(g===generation.current){setReports(old=>after?[...old,...r.rows]:r.rows);setNext(r.next);}}
  else{const r=await listPrivacy(after);if(g===generation.current){setPrivacy(old=>after?[...old,...r.rows]:r.rows);setNext(r.next);}}
 }catch(e){if(g===generation.current)setError(friendlyError(e));}finally{lock.current=false;if(g===generation.current)setBusy(false);}}
 useEffect(()=>{++generation.current;setReports([]);setPrivacy([]);setNext(null);setChoice(null);setNote('');if(allowed)void load(null,tab);return()=>{++generation.current;};},[allowed,tab,uid]);
 async function decide(){if(!choice||lock.current||note.trim().length<5)return;lock.current=true;setBusy(true);setError('');try{await reviewReport(choice.id,choice.decision,note);setReports(old=>old.map(r=>r.id===choice.id?{...r,decision:choice.decision,reviewedAt:Date.now()}:r));setChoice(null);setNote('');}catch(e){setError(friendlyError(e));}finally{lock.current=false;setBusy(false);}}
 return <Screen edges={['top','bottom']}><BackHeader title="Moderação" onBack={()=>router.back()}/><ScrollView contentContainerStyle={st.body}>
 {checking?<Text style={T.small}>Verificando acesso…</Text>:!allowed?<Notice>Acesso exclusivo a moderadores autorizados.</Notice>:<>
 <Notice>Somente denúncias e solicitações de privacidade. Mensagens, arquivos, senhas e chaves privadas não são exibidos.</Notice>
 <View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}><Chip label="Denúncias" on={tab==='reports'} onPress={()=>{if(!busy)setTab('reports');}}/><Chip label="Privacidade" on={tab==='privacy'} onPress={()=>{if(!busy)setTab('privacy');}}/><Chip label="Verificações" on={tab==='verify'} onPress={()=>{if(!busy)setTab('verify');}}/></View>
 {tab==='verify'?<VerifyQueue moderator={uid}/>:<>
 <GhostButton title="Atualizar" onPress={()=>void load(null)}/>
 {busy?<Text style={T.small}>Carregando…</Text>:null}
 {tab==='reports'?reports.map(r=><View key={r.id} style={st.card}><Text style={T.title}>{reasons[r.reason]??'Denúncia'}</Text><Text style={T.label}>{labels[r.decision]}</Text><Text style={T.small} selectable>Denunciante: {r.from}</Text><Text style={T.small} selectable>Conta denunciada: {r.to}</Text><Text style={T.small}>{new Date(r.createdAt).toLocaleString('pt-BR')}</Text>{r.decision==='pending'?<><GhostButton title="Arquivar denúncia" onPress={()=>setChoice({id:r.id,decision:'dismiss'})}/><GhostButton title="Suspender conta" danger onPress={()=>setChoice({id:r.id,decision:'suspend'})}/></>:r.decision==='suspend'?<GhostButton title="Reativar conta" onPress={()=>setChoice({id:r.id,decision:'reinstate'})}/>:null}
 {choice?.id===r.id?<><Notice>{choice.decision==='suspend'?'A conta ficará indisponível e o perfil será ocultado.':choice.decision==='reinstate'?'O acesso será restaurado. O perfil permanecerá oculto até a pessoa reativá-lo.':'A denúncia será arquivada.'} A decisão será auditada.</Notice><Field label="Motivo da decisão" value={note} onChangeText={setNote} multiline maxLength={300}/><PrimaryButton title="Confirmar decisão" disabled={note.trim().length<5} loading={busy} onPress={()=>void decide()}/><GhostButton title="Cancelar" onPress={()=>{setChoice(null);setNote('');}}/></>:null}</View>):privacy.map(p=><View key={p.uid} style={st.card}><Text style={T.label}>Solicitação de exclusão</Text><Text selectable style={T.small}>{p.uid}</Text><Text style={T.small}>{new Date(p.createdAt).toLocaleString('pt-BR')} · {p.state}</Text><Notice>O estado é atualizado pelo processamento do servidor. Registros de auditoria e cópias externas seguem a política de retenção.</Notice></View>)}
 {!busy&&!(tab==='reports'?reports.length:privacy.length)?<Text style={T.small}>Nenhum registro disponível.</Text>:null}
 {next?<PrimaryButton title="Carregar mais" loading={busy} onPress={()=>void load(next)}/>:null}</>}</>}
 {error?<Text style={[T.small,{color:C.danger}]}>{error}</Text>:null}</ScrollView></Screen>;
}
const useSt=makeStyles(({ C }) => ({shot:{width:96,height:128,borderRadius:12,backgroundColor:C.border},body:{padding:16,gap:12,paddingBottom:32},card:{padding:14,gap:8,borderWidth:1,borderColor:C.border,borderRadius:16}}));

// Fila de verificação por selfie: comparação feita por pessoa moderadora (sem reconhecimento facial automático).
// Aprovar grava o selo no perfil; aprovar ou recusar apaga a selfie do pedido. Regras exigem a claim fervModerator.
function VerifyQueue({moderator}:{moderator:string}){
  const { C, T } = useTheme();
 const [rows,setRows]=useState<PendingVerification[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[loaded,setLoaded]=useState(false);
 async function load(){setBusy(true);setError('');try{setRows(await listPendingVerifications());}catch(e){setError(friendlyError(e));}finally{setBusy(false);setLoaded(true);}}
 useEffect(()=>{void load();},[]);
 async function decide(row:PendingVerification,approve:boolean){setBusy(true);setError('');try{await decideVerification(moderator,row,approve);setRows(r=>r.filter(x=>x.uid!==row.uid));}catch(e){setError(friendlyError(e));}finally{setBusy(false);}}
 return <View style={{gap:12}}>
  <Notice>Compare a selfie (com joinha) com as fotos do perfil. A selfie é apagada após a decisão.</Notice>
  <GhostButton title="Atualizar" onPress={()=>void load()}/>
  {busy?<Text style={T.small}>Carregando…</Text>:null}
  {rows.map(r=><VerifyCard key={r.uid} row={r} self={r.uid===moderator} busy={busy} onDecide={a=>void decide(r,a)}/>)}
  {loaded&&!busy&&!rows.length?<Text style={T.small}>Nenhum pedido pendente.</Text>:null}
  {error?<Text style={[T.small,{color:C.danger}]}>{error}</Text>:null}
 </View>;
}
function VerifyCard({row,self,busy,onDecide}:{row:PendingVerification;self:boolean;busy:boolean;onDecide:(approve:boolean)=>void}){
  const { T } = useTheme(); const st = useSt();
 const [profile,setProfile]=useState<PublicProfile|null|undefined>(undefined),[photos,setPhotos]=useState<string[]>([]);
 // Mostra as fotos gravadas no pedido (as do momento do envio), não as atuais: o selo só vale para elas.
 const slots=row.photos.join(',');
 useEffect(()=>{let live=true;void readProfile(row.uid).then(p=>{if(live)setProfile(p);}).catch(()=>{if(live)setProfile(null);});
  void Promise.all(row.photos.map(s=>loadPhoto(row.uid,s).catch(()=>null))).then(extra=>{if(live)setPhotos([...(row.photoURL?[row.photoURL]:[]),...extra.filter((x):x is string=>!!x),...(row.photoThumb?[row.photoThumb]:[])]);});
  return()=>{live=false;};},[row.uid,slots,row.photoURL,row.photoThumb]);
 return <View style={st.card}>
  <Text style={T.title}>{profile?profile.displayName+', '+profile.age:profile===null?'Perfil indisponível':'Carregando…'}</Text>
  <Text style={T.small} selectable>Conta: {row.uid} · {new Date(row.createdAt).toLocaleString('pt-BR')}</Text>
  <View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}>
   <View style={{gap:4}}><Image source={{uri:row.selfie}} style={st.shot} contentFit="cover" accessibilityLabel="Selfie enviada"/><Text style={T.small}>Selfie</Text></View>
   {photos.map((u,i)=><View key={i} style={{gap:4}}><Image source={{uri:u}} style={st.shot} contentFit="cover" accessibilityLabel={'Foto do perfil '+(i+1)}/><Text style={T.small}>{row.photoThumb&&i===photos.length-1?'Card':'Perfil '+(i+1)}</Text></View>)}
  </View>
  {row.legacy?<Notice>Pedido de versão antiga, sem as fotos gravadas. Recuse para a pessoa enviar de novo.</Notice>:null}
  {self?<Notice>Você não pode decidir o próprio pedido.</Notice>:<>
   <PrimaryButton title="Aprovar e dar o selo" disabled={busy||!profile||row.legacy} onPress={()=>onDecide(true)}/>
   <GhostButton title="Recusar" danger disabled={busy} onPress={()=>onDecide(false)}/></>}
 </View>;
}
