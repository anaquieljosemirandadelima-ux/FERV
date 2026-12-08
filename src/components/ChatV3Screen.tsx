import {resetV3Store} from '@/lib/chatV3Store';
import {signInWithGoogle} from '@/lib/googleSignIn';
import {TEXT_SCALE,useSettings} from '@/lib/settings';
import {useEffect,useRef,useState,type ComponentRef} from 'react';
import {AppState,KeyboardAvoidingView,Modal,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {useRouter} from 'expo-router';
import {Image} from 'expo-image';
import {useAuth} from '@/context/AuthProvider';
import {GhostButton,PrimaryButton,PressScale,Screen} from '@/components/ui';
import {Icon,type IconName} from '@/components/Icon';
import {Enter} from '@/components/Motion';
import {openChatV3,type ChatV3Runtime,type LocalChatMessage} from '@/lib/chatV3Runtime';
import {sendDirect,receiveDirect} from '@/lib/p2pTransfer';
import {type MediaPointer} from '@/lib/mediaCrypto';
import {ChatCallPanel} from '@/components/ChatCallPanel';
import {ChatMediaActions} from '@/components/ChatMediaActions';
import {MediaPreview,type PreviewData} from '@/components/MediaPreview';
import {type PickedMedia} from '@/lib/mediaPicker';
import {seenText,watchSeen} from '@/lib/notificationState';
import {watchChatWake} from '@/lib/chatV3Wake';
import {type RemoteDevice} from '@/lib/chatV3Transport';
import {type CallMode} from '@/lib/callProtocol';
import {getAcceptedContact,watchPreferences,savePreferences,type Preferences} from '@/lib/chat';
import {watchRelationProfile} from '@/lib/social';
import {rememberPerson} from '@/lib/personCache';
import {friendlyError} from '@/lib/errors';
import {C,F,T} from '@/theme';
type Link={signingPublicKey:string;expiresAt:number};
type Remote={device:RemoteDevice;verified:boolean;code:string};
const QUICK=['Oi! Tudo bem?','Bora se ver?','Onde você tá?'];
let closing:Promise<unknown>=Promise.resolve();
function dayLabel(t:number){const d=new Date(t),now=new Date(),y=new Date();y.setDate(now.getDate()-1);if(d.toDateString()===now.toDateString())return 'Hoje';if(d.toDateString()===y.toDateString())return 'Ontem';return d.toLocaleDateString('pt-BR',{day:'2-digit',month:'short'});}
const hhmm=(t:number)=>new Date(t).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});

// Conversa igual ao protótipo aprovado. Segurança: criptografia por aparelho; o aparelho do contato é confiado
// automaticamente na primeira vez (como no WhatsApp). Se a chave mudar depois, o envio trava e a pessoa é avisada.
export function ChatV3Screen({id,onArchive}:{id:string;onArchive:()=>void}){
 const uid=useAuth().user?.uid??'',router=useRouter(),scale=TEXT_SCALE[useSettings().textSize];
 const [runtime,setRuntime]=useState<ChatV3Runtime|null>(null),[peer,setPeer]=useState(''),[name,setName]=useState('Conversa'),[photo,setPhoto]=useState<string|null>(null),[online,setOnline]=useState(false),[seen,setSeen]=useState(''),[registered,setRegistered]=useState(false),[device,setDevice]=useState<string|null>(null);
 const [rows,setRows]=useState<LocalChatMessage[]>([]),[remotes,setRemotes]=useState<Remote[]>([]),[links,setLinks]=useState<Link[]>([]),[own,setOwn]=useState<RemoteDevice[]>([]),[prefs,setPrefs]=useState<Preferences>({muted:false,archived:false});
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[draft,setDraft]=useState(''),[status,setStatus]=useState(''),[connected,setConnected]=useState(false),[syncReady,setSyncReady]=useState(false),[options,setOptions]=useState(false),[approval,setApproval]=useState(''),[retry,setRetry]=useState(0),[directStatus,setDirectStatus]=useState(''),[directProgress,setDirectProgress]=useState(0),[directConfirm,setDirectConfirm]=useState<string|null>(null),[preview,setPreview]=useState<PreviewData|null>(null);
 const [attach,setAttach]=useState(false),[call,setCall]=useState<{mode:CallMode;n:number}|null>(null),[showCodes,setShowCodes]=useState(false),[showDevices,setShowDevices]=useState(false);
 const directAbort=useRef<AbortController|null>(null),autoEnroll=useRef(false),allowReset=useRef(false);
 const [replaced,setReplaced]=useState(false);
 const lock=useRef(false),validity=useRef(0),scroll=useRef<ComponentRef<typeof ScrollView>>(null);
 useEffect(()=>{
  const g=++validity.current;let active=true,instance:ChatV3Runtime|undefined,stop:(()=>void)|undefined;
  setRuntime(null);setDevice(null);setReplaced(false);setRows([]);setDraft('');setRemotes([]);setLinks([]);setOwn([]);setError('');setConnected(false);setSyncReady(false);setLoading(true);autoEnroll.current=false;
  const valid=()=>active&&g===validity.current;
  const task=closing.catch(()=>{}).then(async()=>{
   if(!valid()||!uid||!id)return;
   const contact=await getAcceptedContact(id,uid),other=contact.from===uid?contact.to:contact.from;
   if(!valid())return;
   let opened=await openChatV3(uid);instance=opened;if(!valid())return;
   let resolved;
   try{resolved=await opened.resolve();}catch(e){
    // Este celular foi substituído por outro. Só apaga o banco local (histórico e álbuns daqui) depois de um toque da pessoa.
    if(!(e instanceof Error)||!/revogado/.test(e.message))throw e;
    if(!allowReset.current){if(valid())setReplaced(true);return;}
    allowReset.current=false;
    await opened.close();await resetV3Store(uid);if(!valid())return;
    opened=await openChatV3(uid);instance=opened;if(!valid())return;resolved=await opened.resolve();
   }
   if(!valid())return;
   setPeer(other);setRuntime(opened);setRegistered(resolved.registered);setDevice(resolved.deviceId);
   stop=watchRelationProfile(other,p=>{if(valid()){setConnected(!!p);if(p){setName(p.displayName);setPhoto(p.photoURL);rememberPerson(other,{profile:p});}else setRows([]);}},()=>{if(valid()){setConnected(false);setRows([]);setError('Conversa indisponível.');}},()=>{if(valid()){setConnected(false);setRows([]);}});
  }).catch(e=>{if(valid())setError(friendlyError(e));}).finally(()=>{if(valid())setLoading(false);});
  return()=>{active=false;++validity.current;directAbort.current?.abort();stop?.();closing=task.then(()=>instance?.close()).catch(()=>{});};
 },[uid,id,retry]);
 useEffect(()=>{if(!uid||!id)return;return watchPreferences(uid,id,setPrefs,e=>setError(friendlyError(e)));},[uid,id]);
 useEffect(()=>{if(!connected){directAbort.current?.abort();setPreview(null);}const sub=AppState.addEventListener('change',s=>{if(s!=='active')directAbort.current?.abort();});return()=>sub.remove();},[connected]);
 useEffect(()=>{setOnline(false);setSeen('');if(!peer)return;return watchSeen(peer,v=>{setOnline(v.online);setSeen(seenText(v));});},[peer]);
 async function update(rt:ChatV3Runtime,other:string,receive=true){
  const g=validity.current;
  await rt.maintain();
  const list=await rt.peerDevices(other,id);
  // Confiança automática no primeiro uso. verify() fixa a chave; se mudar depois, verified()/verify() lançam erro e o envio fica bloqueado.
  for(const d of list)if(d.identity&&!await rt.verified(other,d))await rt.verify(other,d);
  const next=await Promise.all(list.map(async d=>({device:d,verified:await rt.verified(other,d),code:d.identity?await rt.safetyCode(other,d,id):''})));
  if(g!==validity.current)return;setRemotes(next);
  if(receive)await rt.receive(id,other);
  const history=await rt.history(id);
  if(g===validity.current){setRows(history);setSyncReady(true);}
 }
 async function act(fn:()=>Promise<void>,visible=true){
  if(lock.current)return;lock.current=true;const g=validity.current;if(visible)setBusy(true);setError('');
  try{await fn();}catch(e){if(g===validity.current)setError(friendlyError(e));}finally{lock.current=false;if(g===validity.current)setBusy(false);}
 }
 // Primeiro aparelho da conta: ativa sozinho, sem botão.
 useEffect(()=>{if(!runtime||device||loading||autoEnroll.current)return;autoEnroll.current=true;void act(activate);},[runtime,device,registered,loading]);
 useEffect(()=>{
  if(!runtime||!device||!peer||!connected)return;
  const tick=()=>{if(AppState.currentState==='active'||Platform.OS==='web')void act(async()=>{try{await update(runtime,peer);}catch(e){setSyncReady(false);setRows([]);throw e;}},false);};
  tick();const timer=setInterval(tick,30000);
  const wake=watchChatWake(uid,tick,()=>{setSyncReady(false);setRows([]);});
  const sub=AppState.addEventListener('change',state=>{if(state==='active')tick();else{setRows([]);setSyncReady(false);}});
  return()=>{clearInterval(timer);wake();sub.remove();};
 },[runtime,device,peer,connected,id,uid]);
 useEffect(()=>{if(rows.length)requestAnimationFrame(()=>scroll.current?.scrollToEnd({animated:true}));},[rows.length]);
 async function activate(){if(!runtime)return;let r;try{r=await runtime.replace();}catch{
  // O servidor pede login recente para trocar de celular: confirma com o Google e tenta de novo.
  if(!await signInWithGoogle())throw new Error('Entre com o Google para usar as conversas neste celular.');r=await runtime.replace();}
 setRegistered(r.registered);setDevice(r.deviceId);}
 async function resolve(){if(!runtime)return;const r=await runtime.resolve();setRegistered(r.registered);setDevice(r.deviceId);}
 async function refreshDevices(){if(!runtime)return;const a=await runtime.listOwnDevices(),b=await runtime.listLinks();setOwn(a.devices);setLinks(b.links);}
 async function preference(p:Preferences){await savePreferences(uid,id,p);setPrefs(p);}
 async function transfer(media:MediaPointer,send:boolean){if(!runtime||directAbort.current)return;const control=new AbortController();directAbort.current=control;setDirectConfirm(null);setDirectProgress(0);setDirectStatus(send?'Aguardando aceite no outro aparelho…':'Conectando ao outro aparelho…');try{await (send?sendDirect(runtime,id,peer,media,control.signal,setDirectProgress):receiveDirect(runtime,id,peer,media,control.signal,setDirectProgress));setDirectStatus('Transferência direta concluída.');}catch(e){setDirectStatus(friendlyError(e));}finally{directAbort.current=null;}}
 async function send(text:string){
  if(!runtime||!text.trim())return;
  await act(async()=>{try{const result=await runtime.send(id,peer,text);setDraft(d=>d===text||d.trim()===text?'':d);if(result.error)setError(result.error);}finally{setRows(await runtime.history(id));}});
 }
 const ready=!!runtime&&!!device&&connected&&syncReady&&remotes.length>0&&remotes.every(d=>d.verified);
 const waitingPeer=!!runtime&&!!device&&connected&&syncReady&&remotes.length===0;
 const presence=seen||(prefs.muted?'Silenciada':'Conversa protegida');
 const menu:[IconName,string,()=>void,boolean?][]=[
  ['phone','Ligar por áudio',()=>{setOptions(false);setCall({mode:'audio',n:Date.now()});}],
  [prefs.muted?'bell':'belloff',prefs.muted?'Reativar avisos':'Silenciar',()=>{setOptions(false);void act(()=>preference({...prefs,muted:!prefs.muted}));}],
  ['albums',prefs.archived?'Desarquivar':'Arquivar',()=>{setOptions(false);void act(()=>preference({...prefs,archived:!prefs.archived}));}],
  ['key','Código de segurança',()=>{setOptions(false);setShowCodes(true);}],
  ['devices','Meus aparelhos',()=>{setOptions(false);setShowDevices(true);void act(refreshDevices);}],
  ['revoke','Histórico anterior',()=>{setOptions(false);onArchive();}],
 ];
 let lastDay='';
 return <Screen edges={['top','bottom']}>
 <View style={st.header}>
  <PressScale onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)/conversas')} label="Voltar" style={st.icon}><Icon name="back" size={26} stroke={2.2}/></PressScale>
  <Pressable onPress={()=>peer&&router.push({pathname:'/pessoa/[uid]',params:{uid:peer}})} style={st.who} accessibilityRole="button" accessibilityLabel={'Ver perfil de '+name}>
   <View>{photo?<Image source={{uri:photo}} style={st.avatar} contentFit="cover" transition={250}/>:<View style={[st.avatar,st.noPhoto]}><Icon name="user" size={22} color={C.muted}/></View>}{online?<View style={st.dot}/>:null}</View>
   <View style={{flex:1,minWidth:0}}><Text style={st.name} numberOfLines={1}>{name}</Text><Text style={[st.presence,online?{color:'#16A34A',fontFamily:F.bold}:null]} numberOfLines={1}>{presence}</Text></View>
  </Pressable>
  <PressScale onPress={()=>setCall({mode:'video',n:Date.now()})} disabled={!ready} label="Chamada de vídeo" style={[st.icon,!ready?{opacity:.4}:null]}><Icon name="video" size={24}/></PressScale>
  <PressScale onPress={()=>setOptions(v=>!v)} label="Mais opções" style={[st.more,options?{backgroundColor:C.field}:null]}><View style={st.dots}>{[0,1,2].map(i=><View key={i} style={st.dotSm}/>)}</View></PressScale>
 </View>
 {options?<><Pressable style={st.backdrop} onPress={()=>setOptions(false)} accessibilityLabel="Fechar menu"/><View style={st.menuAnchor}><Enter kind="drop" style={st.menu}>{menu.map(([icon,label,run],i)=><Enter key={label} kind="rise" delay={i*35}><Pressable onPress={run} style={({pressed})=>[st.menuItem,pressed?{backgroundColor:C.yellowSoft}:null]} accessibilityRole="menuitem"><View style={st.menuIcon}><Icon name={icon} size={18}/></View><Text style={st.menuText}>{label}</Text></Pressable></Enter>)}</Enter></View></>:null}
 {runtime&&device?<ChatCallPanel runtime={runtime} requestId={id} peer={peer} name={name} remotes={remotes} ready={ready} disabled={busy||!!directAbort.current} request={call} hideButtons/>:null}
 <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1}}>
 <ScrollView ref={scroll} style={{flex:1}} contentContainerStyle={st.messages} keyboardShouldPersistTaps="handled">
 {loading||(runtime&&!device&&busy)?<Text style={st.system}>Abrindo conversa protegida…</Text>:null}
 {error?<Enter kind="drop" style={st.alert}><Text style={st.alertText}>{error}</Text><PressScale onPress={()=>{setError('');setRetry(v=>v+1);}} label="Tentar novamente" style={st.alertBtn}><Text style={st.alertBtnText}>Tentar novamente</Text></PressScale></Enter>:null}
 {status?<Text style={st.system}>{status}</Text>:null}
 {directStatus?<View style={st.alert}><Text style={st.alertText}>{directStatus} {Math.round(directProgress*100)}%</Text>{directAbort.current?<GhostButton title="Cancelar" onPress={()=>directAbort.current?.abort()}/>:null}</View>:null}
 {!loading&&replaced?<Enter kind="up" style={st.card}><Text style={st.cardTitle}>Suas conversas estão em outro celular</Text><Text style={st.cardText}>Usar aqui desativa o outro celular. O histórico salvo só neste celular será apagado.</Text><PrimaryButton title="Usar neste celular" onPress={()=>{allowReset.current=true;setReplaced(false);setRetry(v=>v+1);}}/></Enter>:null}
 {!loading&&runtime&&!device&&!busy&&error?<Enter kind="up" style={st.card}><Text style={st.cardTitle}>Não deu para abrir a conversa</Text><Text style={st.cardText}>Confira a internet e tente de novo.</Text><PrimaryButton title="Tentar de novo" onPress={()=>{autoEnroll.current=false;setError('');void act(activate);}}/></Enter>:null}
 {waitingPeer?<Text style={st.system}>{name} ainda não abriu a nova versão do FERV. A mensagem pode ser enviada assim que abrir.</Text>:null}
 {runtime&&device&&connected&&!syncReady&&!error?<Text style={st.system}>Sincronizando…</Text>:null}
 {syncReady&&ready&&!rows.length?<Enter kind="fade"><Text style={st.emptyChat}>Conversa protegida. Diga um oi! 👋</Text></Enter>:null}
 {(syncReady?rows:[]).map((row,index)=>{const mine=row.from===uid,day=dayLabel(row.createdAt),showDay=day!==lastDay;lastDay=day;return <View key={row.from+':'+row.id}>
  {showDay?<Text style={st.day}>{day}</Text>:null}
  <Enter kind="up" delay={Math.max(0,Math.min(8,index-rows.length+8))*25} style={[st.line,mine?{justifyContent:'flex-end'}:null]}>
  <View style={[st.bubble,mine?st.mine:st.theirs]}>
   {row.media?<View style={{gap:8}}><View style={st.fileRow}><View style={st.fileIcon}><Icon name={row.media.mime.startsWith('image/')?'img':row.media.mime.startsWith('audio/')?'mic':row.media.mime.startsWith('video/')?'video':'file'} size={20}/></View><View style={{flex:1}}><Text style={st.fileName} numberOfLines={1}>{row.media.name||'Arquivo'}</Text><Text style={st.fileMeta}>{Math.ceil(row.media.bytes/1024)} KB{row.media.transport==='p2p'?' · direto':''}</Text></View></View>
    <View style={st.fileActions}><SmallBtn label="Abrir" onPress={()=>void act(async()=>{const bytes=await runtime!.downloadMedia(row.media!);setPreview({data:bytes,name:row.media!.name,mime:row.media!.mime});})}/>
    {row.media.transport==='p2p'?<><SmallBtn label={mine?'Transmitir':'Receber'} onPress={()=>setDirectConfirm(row.media!.mediaId)}/><SmallBtn label="Apagar cópia" onPress={()=>void act(async()=>{await runtime!.removeDirectLocal(row.media!);setStatus('Cópia local apagada.');})}/></>:null}
    {mine&&row.media.transport!=='p2p'?<SmallBtn label="Remover do servidor" onPress={()=>void act(async()=>{await runtime!.removeMedia(row.media!);setStatus('Arquivo removido do servidor. Cópias salvas não são apagadas.');})}/>:null}</View>
    {directConfirm===row.media.mediaId?<View style={{gap:6}}><Text style={st.fileMeta}>O outro aparelho precisa estar com a conversa aberta. A conexão direta pode revelar seu IP ao contato.</Text><SmallBtn label="Confirmar conexão direta" onPress={()=>void transfer(row.media!,mine)}/></View>:null}</View>:null}
   {row.text?<View style={st.textRow}><Text style={[st.text,scale!==1?{fontSize:16*scale,lineHeight:22*scale}:null]} selectable>{row.text}</Text><View style={st.meta}><Text style={[st.time,mine?{color:'#92400E'}:null]}>{hhmm(row.createdAt)}</Text>{mine?<Icon name={row.status==='pending'?'clock':'checks'} size={14} color={row.status==='pending'?'#92400E':C.ink} stroke={2.2}/>:null}</View></View>:<View style={[st.meta,{alignSelf:'flex-end'}]}><Text style={st.time}>{hhmm(row.createdAt)}</Text></View>}
   {row.status==='pending'?<Pressable onPress={()=>void act(async()=>{const result=await runtime!.retry(id,row.id);if(result.error)setError(result.error);setRows(await runtime!.history(id));})}><Text style={st.retry}>Não enviada · tocar para repetir</Text></Pressable>:null}
  </View></Enter></View>;})}
 </ScrollView>
 {ready&&runtime?<View style={st.composerWrap}>
  {!rows.length&&!draft?<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.quick}>{QUICK.map((q,i)=><Enter key={q} kind="up" delay={i*40}><PressScale onPress={()=>void send(q)} label={q} style={st.quickChip}><Text style={st.quickText}>{q}</Text></PressScale></Enter>)}</ScrollView>:null}
  {attach?<Enter kind="up"><ChatMediaActions open disabled={busy||!!directAbort.current} direct={remotes.length===1} onDirect={async(file:PickedMedia)=>{if(lock.current)throw Error('Aguarde a operação atual.');await act(async()=>{const row=await runtime.directMedia(id,peer,file);setRows(await runtime.history(id));if(row.error)throw Error(row.error);setDirectStatus('Convite enviado. Toque em Transmitir no arquivo e peça ao contato para receber.');});}} onSend={async(file:PickedMedia)=>{if(lock.current)throw new Error('Aguarde a operação atual.');await act(async()=>{const row=await runtime.sendMedia(id,peer,file);setRows(await runtime.history(id));if(row.error)throw new Error(row.error);});}}/></Enter>:null}
  <View style={st.composer}>
   <PressScale onPress={()=>setAttach(v=>!v)} label={attach?'Fechar anexos':'Anexar'} style={[st.icon,{transform:[{rotate:attach?'45deg':'0deg'}]}]}><Icon name="plus" size={26} stroke={2.2}/></PressScale>
   <View style={st.inputBox}><Icon name="smile" size={22} color={C.text2}/><TextInput value={draft} onChangeText={setDraft} maxLength={2000} multiline placeholder="Mensagem" placeholderTextColor={C.muted} style={st.input} onFocus={()=>setAttach(false)} accessibilityLabel="Mensagem"/></View>
   {draft.trim()?<Enter kind="pop"><PressScale onPress={()=>void send(draft)} disabled={busy} label="Enviar" style={st.sendBtn}><Icon name="send" size={22} stroke={2.2}/></PressScale></Enter>
   :<PressScale onPress={()=>setAttach(true)} label="Gravar áudio" style={st.sendBtn}><Icon name="mic" size={22} stroke={2.2}/></PressScale>}
  </View>
 </View>:null}
 </KeyboardAvoidingView>
 <Modal visible={showCodes} transparent animationType="slide" onRequestClose={()=>setShowCodes(false)}><Pressable style={st.sheetBg} onPress={()=>setShowCodes(false)}/><View style={st.sheet}><View style={st.grip}/><Text style={st.sheetTitle}>Código de segurança</Text><Text style={st.cardText}>Opcional: compare com {name} pessoalmente. Se os números forem iguais, ninguém está no meio da conversa. Se a chave do contato mudar, a conversa trava e avisa.</Text>{remotes.map(r=><Text key={r.device.deviceId} selectable style={st.code}>{r.code||'Sem chave publicada'}</Text>)}{!remotes.length?<Text style={st.cardText}>O contato ainda não ativou a conversa protegida.</Text>:null}<GhostButton title="Fechar" onPress={()=>setShowCodes(false)}/></View></Modal>
 <Modal visible={showDevices} transparent animationType="slide" onRequestClose={()=>setShowDevices(false)}><Pressable style={st.sheetBg} onPress={()=>setShowDevices(false)}/><View style={st.sheet}><View style={st.grip}/><Text style={st.sheetTitle}>Meus aparelhos</Text><ScrollView style={{maxHeight:420}} contentContainerStyle={{gap:10}}>
  {own.map(d=><View key={d.deviceId} style={{gap:6}}><Text style={T.body}>{d.deviceId===device?'Este aparelho':'Aparelho '+d.deviceId.slice(0,8)} · {new Date(d.createdAt).toLocaleDateString('pt-BR')}</Text>{d.deviceId!==device?(approval==='revoke:'+d.deviceId?<PrimaryButton title="Confirmar remoção" loading={busy} onPress={()=>void act(async()=>{await runtime!.revoke(d.deviceId);setApproval('');await refreshDevices();})}/>:<GhostButton danger title="Remover aparelho" onPress={()=>setApproval('revoke:'+d.deviceId)}/>):null}</View>)}
  {links.length?<Text style={T.label}>Pedidos de vinculação</Text>:null}
  {links.map(l=><View key={l.signingPublicKey} style={{gap:6}}><Text selectable style={T.small}>{l.signingPublicKey}</Text>{approval===l.signingPublicKey?<PrimaryButton title="Códigos conferem, vincular" loading={busy} onPress={()=>void act(async()=>{await runtime!.approveLink(l.signingPublicKey);setApproval('');await refreshDevices();})}/>:<GhostButton title="Comparar e aprovar" onPress={()=>setApproval(l.signingPublicKey)}/>}</View>)}
 </ScrollView><GhostButton title="Fechar" onPress={()=>setShowDevices(false)}/></View></Modal>
 <MediaPreview value={preview} onClose={()=>setPreview(null)}/></Screen>;
}
function SmallBtn({label,onPress}:{label:string;onPress:()=>void}){return <PressScale onPress={onPress} label={label} style={st.small}><Text style={st.smallText}>{label}</Text></PressScale>;}
const st=StyleSheet.create({
 header:{paddingTop:14,paddingBottom:8,paddingHorizontal:6,flexDirection:'row',alignItems:'center',gap:6,borderBottomWidth:1,borderColor:C.line},
 icon:{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center'},
 more:{width:40,height:44,borderRadius:20,alignItems:'center',justifyContent:'center'},
 dots:{gap:3,alignItems:'center'},dotSm:{width:4,height:4,borderRadius:2,backgroundColor:C.ink},
 who:{flex:1,minWidth:0,flexDirection:'row',alignItems:'center',gap:10},
 avatar:{width:44,height:44,borderRadius:22,backgroundColor:C.field},noPhoto:{alignItems:'center',justifyContent:'center'},
 dot:{position:'absolute',right:-1,bottom:-1,width:14,height:14,borderRadius:7,backgroundColor:C.online,borderWidth:2.5,borderColor:C.bg},
 name:{fontFamily:F.heavy,fontSize:17,color:C.ink},presence:{fontFamily:F.regular,fontSize:13,color:C.text2},
 backdrop:{position:'absolute',left:0,right:0,top:0,bottom:0,zIndex:5},
 menuAnchor:{height:0,zIndex:6},
 menu:{position:'absolute',right:10,top:4,width:240,padding:6,borderRadius:22,borderWidth:1,borderColor:C.line,backgroundColor:C.bg,shadowColor:C.ink,shadowOpacity:.16,shadowRadius:22,shadowOffset:{width:0,height:8},elevation:10},
 menuItem:{height:48,borderRadius:14,flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:8},
 menuIcon:{width:32,height:32,borderRadius:10,backgroundColor:C.yellowSoft,alignItems:'center',justifyContent:'center'},
 menuText:{fontFamily:F.semibold,fontSize:15,color:C.ink},
 messages:{paddingHorizontal:12,paddingTop:10,paddingBottom:14,gap:6},
 system:{alignSelf:'center',textAlign:'center',fontFamily:F.semibold,fontSize:12,color:C.text2,backgroundColor:C.field,borderRadius:10,paddingHorizontal:10,paddingVertical:5,overflow:'hidden',maxWidth:'90%'},
 emptyChat:{marginTop:40,textAlign:'center',fontFamily:F.regular,fontSize:15,color:C.text2},
 day:{alignSelf:'center',fontFamily:F.semibold,fontSize:12,color:C.text2,backgroundColor:C.field,borderRadius:10,paddingHorizontal:10,paddingVertical:4,overflow:'hidden',marginVertical:6},
 alert:{alignSelf:'stretch',gap:8,padding:12,borderRadius:16,backgroundColor:C.dangerSoft},
 alertText:{fontFamily:F.regular,fontSize:14,lineHeight:20,color:C.danger},
 alertBtn:{alignSelf:'flex-start',height:34,paddingHorizontal:14,borderRadius:17,backgroundColor:C.bg,justifyContent:'center'},
 alertBtnText:{fontFamily:F.bold,fontSize:13,color:C.danger},
 card:{gap:10,padding:16,borderRadius:20,borderWidth:1,borderColor:C.line,backgroundColor:'#FEFCE8'},
 cardTitle:{fontFamily:F.heavy,fontSize:17,color:C.ink},cardText:{fontFamily:F.regular,fontSize:14,lineHeight:20,color:C.text2},
 line:{flexDirection:'row'},
 bubble:{maxWidth:'80%',minWidth:90,paddingHorizontal:12,paddingVertical:8,gap:4},
 mine:{backgroundColor:'#FDE68A',borderRadius:18,borderTopRightRadius:6},
 theirs:{backgroundColor:C.field,borderRadius:18,borderTopLeftRadius:6},
 textRow:{flexDirection:'row',flexWrap:'wrap',alignItems:'flex-end',justifyContent:'flex-end',gap:10},
 text:{flexGrow:1,flexShrink:1,fontFamily:F.regular,fontSize:16,lineHeight:22,color:C.ink},
 meta:{flexDirection:'row',alignItems:'center',gap:3},time:{fontFamily:F.regular,fontSize:11,color:C.text3},
 retry:{fontFamily:F.bold,fontSize:12,color:C.danger},
 fileRow:{flexDirection:'row',alignItems:'center',gap:10},fileIcon:{width:40,height:40,borderRadius:12,backgroundColor:'rgba(255,255,255,.7)',alignItems:'center',justifyContent:'center'},
 fileName:{fontFamily:F.bold,fontSize:15,color:C.ink},fileMeta:{fontFamily:F.regular,fontSize:12,color:C.text3},
 fileActions:{flexDirection:'row',flexWrap:'wrap',gap:6},
 small:{height:32,paddingHorizontal:12,borderRadius:16,backgroundColor:'rgba(255,255,255,.85)',justifyContent:'center'},smallText:{fontFamily:F.bold,fontSize:13,color:C.ink},
 composerWrap:{borderTopWidth:1,borderColor:C.line,paddingTop:8,paddingBottom:8,gap:8,backgroundColor:C.bg},
 quick:{gap:6,paddingHorizontal:10},quickChip:{height:36,paddingHorizontal:14,borderRadius:18,borderWidth:1,borderColor:C.border,backgroundColor:C.bg,justifyContent:'center'},quickText:{fontFamily:F.semibold,fontSize:14,color:C.ink},
 composer:{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:10},
 inputBox:{flex:1,minHeight:48,borderRadius:24,borderWidth:1,borderColor:C.border,flexDirection:'row',alignItems:'center',gap:6,paddingLeft:12,paddingRight:12},
 input:{flex:1,minHeight:46,maxHeight:110,paddingVertical:12,fontFamily:F.regular,fontSize:16,color:C.ink},
 sendBtn:{width:50,height:50,borderRadius:25,backgroundColor:C.yellow,alignItems:'center',justifyContent:'center'},
 sheetBg:{flex:1,backgroundColor:C.overlay},
 sheet:{backgroundColor:C.bg,borderTopLeftRadius:28,borderTopRightRadius:28,paddingHorizontal:20,paddingTop:12,paddingBottom:34,gap:12},
 grip:{alignSelf:'center',width:40,height:5,borderRadius:3,backgroundColor:C.borderStrong},
 sheetTitle:{fontFamily:F.heavy,fontSize:20,color:C.ink},
 code:{fontFamily:F.bold,fontSize:18,letterSpacing:1,color:C.ink,textAlign:'center',paddingVertical:8,backgroundColor:C.field,borderRadius:14,overflow:'hidden'},
});
