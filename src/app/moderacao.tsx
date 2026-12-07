import {useEffect,useRef,useState} from 'react';
import {ScrollView,Text,View,StyleSheet} from 'react-native';
import {useRouter} from 'expo-router';
import {useAuth} from '@/context/AuthProvider';
import {BackHeader,Chip,Field,GhostButton,Notice,PrimaryButton,Screen} from '@/components/ui';
import {isModerator,listReports,listPrivacy,reviewReport,type ReportRow,type PrivacyRow} from '@/lib/moderation';
import {friendlyError} from '@/lib/errors';
import {T,C} from '@/theme';
const reasons:Record<string,string>={harassment:'Assédio',spam:'Spam',underage:'Suspeita de menor de idade',impersonation:'Falsidade ideológica',other:'Outro'};
const labels:Record<string,string>={pending:'Pendente',dismiss:'Arquivada',suspend:'Conta suspensa',reinstate:'Conta reativada'};
export default function Moderacao(){
 const router=useRouter(),uid=useAuth().user?.uid??'';
 const [allowed,setAllowed]=useState(false),[checking,setChecking]=useState(true),[tab,setTab]=useState<'reports'|'privacy'>('reports'),[reports,setReports]=useState<ReportRow[]>([]),[privacy,setPrivacy]=useState<PrivacyRow[]>([]),[next,setNext]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[note,setNote]=useState(''),[choice,setChoice]=useState<{id:string;decision:'dismiss'|'suspend'|'reinstate'}|null>(null);
 const generation=useRef(0),lock=useRef(false);
 useEffect(()=>{let live=true;setAllowed(false);setChecking(true);void isModerator(uid).then(ok=>{if(live)setAllowed(ok);}).catch(()=>{}).finally(()=>{if(live)setChecking(false);});return()=>{live=false;};},[uid]);
 async function load(after:string|null,kind=tab){if(lock.current)return;lock.current=true;setBusy(true);setError('');const g=generation.current;try{
  if(kind==='reports'){const r=await listReports(after);if(g===generation.current){setReports(old=>after?[...old,...r.rows]:r.rows);setNext(r.next);}}
  else{const r=await listPrivacy(after);if(g===generation.current){setPrivacy(old=>after?[...old,...r.rows]:r.rows);setNext(r.next);}}
 }catch(e){if(g===generation.current)setError(friendlyError(e));}finally{lock.current=false;if(g===generation.current)setBusy(false);}}
 useEffect(()=>{++generation.current;setReports([]);setPrivacy([]);setNext(null);setChoice(null);setNote('');if(allowed)void load(null,tab);return()=>{++generation.current;};},[allowed,tab,uid]);
 async function decide(){if(!choice||lock.current||note.trim().length<5)return;lock.current=true;setBusy(true);setError('');try{await reviewReport(choice.id,choice.decision,note);setReports(old=>old.map(r=>r.id===choice.id?{...r,decision:choice.decision,reviewedAt:Date.now()}:r));setChoice(null);setNote('');}catch(e){setError(friendlyError(e));}finally{lock.current=false;setBusy(false);}}
 return <Screen edges={['top','bottom']}><BackHeader title="Moderação" onBack={()=>router.back()}/><ScrollView contentContainerStyle={st.body}>
 {checking?<Text style={T.small}>Verificando acesso…</Text>:!allowed?<Notice>Acesso exclusivo a moderadores autorizados.</Notice>:<>
 <Notice>Somente denúncias e solicitações de privacidade. Mensagens, arquivos, senhas e chaves privadas não são exibidos.</Notice>
 <View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}><Chip label="Denúncias" on={tab==='reports'} onPress={()=>{if(!busy)setTab('reports');}}/><Chip label="Privacidade" on={tab==='privacy'} onPress={()=>{if(!busy)setTab('privacy');}}/></View>
 <GhostButton title="Atualizar" onPress={()=>void load(null)}/>
 {busy?<Text style={T.small}>Carregando…</Text>:null}
 {tab==='reports'?reports.map(r=><View key={r.id} style={st.card}><Text style={T.title}>{reasons[r.reason]??'Denúncia'}</Text><Text style={T.label}>{labels[r.decision]}</Text><Text style={T.small} selectable>Denunciante: {r.from}</Text><Text style={T.small} selectable>Conta denunciada: {r.to}</Text><Text style={T.small}>{new Date(r.createdAt).toLocaleString('pt-BR')}</Text>{r.decision==='pending'?<><GhostButton title="Arquivar denúncia" onPress={()=>setChoice({id:r.id,decision:'dismiss'})}/><GhostButton title="Suspender conta" danger onPress={()=>setChoice({id:r.id,decision:'suspend'})}/></>:r.decision==='suspend'?<GhostButton title="Reativar conta" onPress={()=>setChoice({id:r.id,decision:'reinstate'})}/>:null}
 {choice?.id===r.id?<><Notice>{choice.decision==='suspend'?'A conta ficará indisponível e o perfil será ocultado.':choice.decision==='reinstate'?'O acesso será restaurado. O perfil permanecerá oculto até a pessoa reativá-lo.':'A denúncia será arquivada.'} A decisão será auditada.</Notice><Field label="Motivo da decisão" value={note} onChangeText={setNote} multiline maxLength={300}/><PrimaryButton title="Confirmar decisão" disabled={note.trim().length<5} loading={busy} onPress={()=>void decide()}/><GhostButton title="Cancelar" onPress={()=>{setChoice(null);setNote('');}}/></>:null}</View>):privacy.map(p=><View key={p.uid} style={st.card}><Text style={T.label}>Solicitação de exclusão</Text><Text selectable style={T.small}>{p.uid}</Text><Text style={T.small}>{new Date(p.createdAt).toLocaleString('pt-BR')} · {p.state}</Text><Notice>O estado é atualizado pelo processamento do servidor. Registros de auditoria e cópias externas seguem a política de retenção.</Notice></View>)}
 {!busy&&!(tab==='reports'?reports.length:privacy.length)?<Text style={T.small}>Nenhum registro disponível.</Text>:null}
 {next?<PrimaryButton title="Carregar mais" loading={busy} onPress={()=>void load(next)}/>:null}</>}
 {error?<Text style={[T.small,{color:C.danger}]}>{error}</Text>:null}</ScrollView></Screen>;
}
const st=StyleSheet.create({body:{padding:16,gap:12,paddingBottom:32},card:{padding:14,gap:8,borderWidth:1,borderColor:C.border,borderRadius:16}});
