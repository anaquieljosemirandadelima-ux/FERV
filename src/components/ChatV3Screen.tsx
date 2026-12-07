import {useEffect,useRef,useState,type ComponentRef} from 'react';
import {AppState,KeyboardAvoidingView,Platform,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {useRouter} from 'expo-router';
import {useAuth} from '@/context/AuthProvider';
import {BackHeader,Field,GhostButton,Notice,PrimaryButton,Screen} from '@/components/ui';
import {openChatV3,type ChatV3Runtime,type LocalChatMessage} from '@/lib/chatV3Runtime';
import {sendDirect,receiveDirect} from '@/lib/p2pTransfer';
import {type MediaPointer} from '@/lib/mediaCrypto';
import {ChatCallPanel} from '@/components/ChatCallPanel';
import {ChatMediaActions} from '@/components/ChatMediaActions';
import {MediaPreview,type PreviewData} from '@/components/MediaPreview';
import {type PickedMedia} from '@/lib/mediaPicker';
import {watchPresence} from '@/lib/notificationState';
import {watchChatWake} from '@/lib/chatV3Wake';
import {type RemoteDevice} from '@/lib/chatV3Transport';
import {getAcceptedContact,watchPreferences,savePreferences,type Preferences} from '@/lib/chat';
import {watchRelationProfile} from '@/lib/social';
import {friendlyError} from '@/lib/errors';
import {C,T,F} from '@/theme';
type Link={signingPublicKey:string;expiresAt:number};
type Remote={device:RemoteDevice;verified:boolean;code:string};
let closing:Promise<unknown>=Promise.resolve();
export function ChatV3Screen({id,onArchive}:{id:string;onArchive:()=>void}){
 const uid=useAuth().user?.uid??'',router=useRouter();
 const [runtime,setRuntime]=useState<ChatV3Runtime|null>(null),[peer,setPeer]=useState(''),[name,setName]=useState('Conversa'),[online,setOnline]=useState(false),[registered,setRegistered]=useState(false),[device,setDevice]=useState<string|null>(null);
 const [rows,setRows]=useState<LocalChatMessage[]>([]),[remotes,setRemotes]=useState<Remote[]>([]),[links,setLinks]=useState<Link[]>([]),[own,setOwn]=useState<RemoteDevice[]>([]),[prefs,setPrefs]=useState<Preferences>({muted:false,archived:false});
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[draft,setDraft]=useState(''),[status,setStatus]=useState(''),[connected,setConnected]=useState(false),[syncReady,setSyncReady]=useState(false),[options,setOptions]=useState(false),[approval,setApproval]=useState(''),[retry,setRetry]=useState(0),[directStatus,setDirectStatus]=useState(''),[directProgress,setDirectProgress]=useState(0),[directConfirm,setDirectConfirm]=useState<string|null>(null),[preview,setPreview]=useState<PreviewData|null>(null);
 const directAbort=useRef<AbortController|null>(null);
 const lock=useRef(false),validity=useRef(0),scroll=useRef<ComponentRef<typeof ScrollView>>(null);
 useEffect(()=>{
  const g=++validity.current;let active=true,instance:ChatV3Runtime|undefined,stop:(()=>void)|undefined;
  setRuntime(null);setDevice(null);setRows([]);setDraft('');setRemotes([]);setLinks([]);setOwn([]);setError('');setConnected(false);setSyncReady(false);setLoading(true);
  const valid=()=>active&&g===validity.current;
  const task=closing.catch(()=>{}).then(async()=>{
   if(!valid()||!uid||!id)return;
   const contact=await getAcceptedContact(id,uid),other=contact.from===uid?contact.to:contact.from;
   if(!valid())return;
   const opened=await openChatV3(uid);instance=opened;if(!valid())return;
   const resolved=await opened.resolve();if(!valid())return;
   setPeer(other);setRuntime(opened);setRegistered(resolved.registered);setDevice(resolved.deviceId);
   stop=watchRelationProfile(other,p=>{if(valid()){setConnected(!!p);if(p)setName(p.displayName);else setRows([]);}},()=>{if(valid()){setConnected(false);setRows([]);setError('Conversa indisponível.');}},()=>{if(valid()){setConnected(false);setRows([]);}});
  }).catch(e=>{if(valid())setError(friendlyError(e));}).finally(()=>{if(valid())setLoading(false);});
  return()=>{active=false;++validity.current;directAbort.current?.abort();stop?.();closing=task.then(()=>instance?.close()).catch(()=>{});};
 },[uid,id,retry]);
 useEffect(()=>{if(!uid||!id)return;return watchPreferences(uid,id,setPrefs,e=>setError(friendlyError(e)));},[uid,id]);
 useEffect(()=>{if(!connected){directAbort.current?.abort();setPreview(null);}const sub=AppState.addEventListener('change',s=>{if(s!=='active')directAbort.current?.abort();});return()=>sub.remove();},[connected]);
 useEffect(()=>{setOnline(false);if(!peer)return;return watchPresence(peer,setOnline);},[peer]);
 async function update(rt:ChatV3Runtime,other:string,receive=true){
  const g=validity.current;
  await rt.maintain();
  const list=await rt.peerDevices(other,id);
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
 useEffect(()=>{
  if(!runtime||!device||!peer||!connected)return;
  const tick=()=>{if(AppState.currentState==='active'||Platform.OS==='web')void act(async()=>{try{await update(runtime,peer);}catch(e){setSyncReady(false);setRows([]);throw e;}},false);};
  tick();const timer=setInterval(tick,60000);
  const wake=watchChatWake(uid,tick,()=>{setSyncReady(false);setRows([]);});
  const sub=AppState.addEventListener('change',state=>{if(state==='active')tick();else{setRows([]);setSyncReady(false);}});
  return()=>{clearInterval(timer);wake();sub.remove();};
 },[runtime,device,peer,connected,id,uid]);
 async function activate(){if(!runtime)return;const r=await runtime.enroll();setRegistered(r.registered);setDevice(r.deviceId);}
 async function resolve(){if(!runtime)return;const r=await runtime.resolve();setRegistered(r.registered);setDevice(r.deviceId);}
 async function refreshDevices(){if(!runtime)return;const a=await runtime.listOwnDevices(),b=await runtime.listLinks();setOwn(a.devices);setLinks(b.links);}
 async function preference(p:Preferences){await savePreferences(uid,id,p);setPrefs(p);}
 async function transfer(media:MediaPointer,send:boolean){if(!runtime||directAbort.current)return;const control=new AbortController();directAbort.current=control;setDirectConfirm(null);setDirectProgress(0);setDirectStatus(send?'Aguardando aceite no outro aparelho…':'Conectando ao outro aparelho…');try{await (send?sendDirect(runtime,id,peer,media,control.signal,setDirectProgress):receiveDirect(runtime,id,peer,media,control.signal,setDirectProgress));setDirectStatus('Transferência direta concluída.');}catch(e){setDirectStatus(friendlyError(e));}finally{directAbort.current=null;}}
 const ready=!!runtime&&!!device&&connected&&syncReady&&remotes.length>0&&remotes.every(d=>d.verified);
 return <Screen edges={['top','bottom']}><BackHeader title={online?name+' · Ativo há pouco':name} onBack={()=>router.canGoBack()?router.back():router.replace('/(tabs)/conversas')} right={<GhostButton title="Opções" onPress={()=>setOptions(v=>!v)}/>}/>
 {runtime&&device?<ChatCallPanel runtime={runtime} requestId={id} peer={peer} name={name} remotes={remotes} ready={ready} disabled={busy||!!directAbort.current}/>:null}
 <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1}}>
 <ScrollView ref={scroll} style={{flex:1}} contentContainerStyle={st.messages} keyboardShouldPersistTaps="handled">
 {loading?<Text style={T.small}>Abrindo armazenamento criptografado…</Text>:null}
 {error?<><Text style={[T.small,{color:C.danger}]}>{error}</Text><GhostButton title="Tentar novamente" onPress={()=>setRetry(v=>v+1)}/></>:null}
 {status?<Notice>{status}</Notice>:null}
 {directStatus?<><Notice>{directStatus} {Math.round(directProgress*100)}%</Notice>{directAbort.current?<GhostButton title="Cancelar transferência direta" onPress={()=>directAbort.current?.abort()}/>:null}</>:null}
 {!loading&&runtime&&!device?<><Notice>Ative este aparelho para usar as conversas protegidas. A chave é própria deste aparelho e não é copiada de outro.</Notice>{registered?<><PrimaryButton title="Solicitar vinculação" loading={busy} onPress={()=>void act(async()=>{await runtime.requestLink();setStatus('Compare o código deste aparelho no aparelho já autorizado e aprove a solicitação.');})}/><Text selectable style={T.small}>{runtime.publicKey}</Text><GhostButton title="Verificar aprovação" onPress={()=>void act(resolve)}/></>:<PrimaryButton title="Ativar primeiro aparelho" loading={busy} onPress={()=>void act(activate)}/>}</>:null}
 {options?<View style={{gap:8}}>
 <GhostButton title={prefs.muted?'Reativar avisos':'Silenciar'} onPress={()=>void act(()=>preference({...prefs,muted:!prefs.muted}))}/>
 <GhostButton title={prefs.archived?'Desarquivar':'Arquivar'} onPress={()=>void act(()=>preference({...prefs,archived:!prefs.archived}))}/>
 <GhostButton title="Histórico do protocolo anterior (somente leitura)" onPress={onArchive}/>
 {runtime&&device?<><GhostButton title="Gerenciar aparelhos" onPress={()=>void act(refreshDevices)}/>{own.map(d=><View key={d.deviceId} style={{gap:4}}><Text style={T.small}>{d.deviceId===device?'Este aparelho':d.deviceId} · {new Date(d.createdAt).toLocaleDateString('pt-BR')}</Text>{d.deviceId!==device?<GhostButton danger title="Revogar aparelho" onPress={()=>{setApproval('revoke:'+d.deviceId);}}/>:null}{approval==='revoke:'+d.deviceId?<PrimaryButton title="Confirmar revogação" loading={busy} onPress={()=>void act(async()=>{await runtime.revoke(d.deviceId);setApproval('');await refreshDevices();})}/>:null}</View>)}
 {links.length?<Text style={T.label}>Vinculações pendentes</Text>:null}{links.map(l=><View key={l.signingPublicKey} style={{gap:6}}><Text selectable style={T.small}>{l.signingPublicKey}</Text><GhostButton title="Comparar código do novo aparelho" onPress={()=>setApproval(l.signingPublicKey)}/>{approval===l.signingPublicKey?<><Notice>Confirme somente após comparar todos os caracteres diretamente no aparelho novo.</Notice><PrimaryButton title="Códigos conferem, vincular" loading={busy} onPress={()=>void act(async()=>{await runtime.approveLink(l.signingPublicKey);setApproval('');await refreshDevices();})}/></>:null}</View>)}</>:null}
 </View>:null}
 {runtime&&device&&connected?<>{!syncReady?<Notice>Aguardando sincronização segura.</Notice>:null}<Notice>Criptografia por sessão e aparelho. Novos aparelhos exigem verificação de identidade.</Notice>{remotes.length===0?<Notice>O contato precisa ativar a nova segurança neste aplicativo.</Notice>:null}{remotes.filter(d=>!d.verified).map(d=><View key={d.device.deviceId} style={{gap:8}}><Text style={T.label}>Verificar aparelho do contato</Text>{d.code?<><Text selectable style={T.body}>{d.code}</Text><Notice>Compare o código com o contato em um canal confiável. Não confirme códigos diferentes.</Notice><PrimaryButton title="Os códigos conferem" loading={busy} onPress={()=>void act(async()=>{await runtime.verify(peer,d.device);await update(runtime,peer);})}/></>:<Text style={T.small}>O aparelho ainda não publicou suas chaves.</Text>}</View>)}<GhostButton title="Sincronizar mensagens" onPress={()=>void act(()=>update(runtime,peer))}/>{(syncReady?rows:[]).map(row=><View key={row.from+':'+row.id} style={[st.bubble,row.from===uid?st.mine:st.theirs]}><Text style={T.body} selectable>{row.text}</Text><Text style={T.small}>{new Date(row.createdAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})} · {row.status==='pending'?'Pendente':row.status==='sent'?'Enviado':'Recebido'}</Text>{row.media?<><Text style={T.small}>{row.media.mime} · {Math.ceil(row.media.bytes/1024)} KB</Text><GhostButton title="Abrir / salvar arquivo" onPress={()=>void act(async()=>{const bytes=await runtime.downloadMedia(row.media!);setPreview({data:bytes,name:row.media!.name,mime:row.media!.mime});})}/>{row.media.transport==='p2p'?<><Text style={T.small}>Arquivo direto (P2P)</Text><GhostButton title="Apagar cópia local" danger onPress={()=>void act(async()=>{await runtime.removeDirectLocal(row.media!);setStatus('Cópia local apagada.');})}/><GhostButton title={row.from===uid?'Transmitir diretamente':'Aceitar transferência direta'} onPress={()=>setDirectConfirm(row.media!.mediaId)}/>{directConfirm===row.media.mediaId?<><Notice>O outro aparelho deve estar conectado. A conexão direta pode expor seu endereço IP ao contato.</Notice><PrimaryButton title="Confirmar conexão direta" disabled={!!directAbort.current} onPress={()=>void transfer(row.media!,row.from===uid)}/></>:null}</>:null}{row.from===uid&&row.media.transport!=='p2p'?<GhostButton title="Remover do servidor" danger onPress={()=>void act(async()=>{await runtime.removeMedia(row.media!);setStatus('Arquivo removido do servidor. Cópias salvas não são apagadas.');})}/>:null}</>:null}{row.status==='pending'?<GhostButton title="Repetir envio" onPress={()=>void act(async()=>{const result=await runtime.retry(id,row.id);if(result.error)setError(result.error);setRows(await runtime.history(id));})}/>:null}</View>)}</>:null}
 </ScrollView>
 {ready&&runtime?<ChatMediaActions disabled={busy||!!directAbort.current} direct={remotes.length===1} onDirect={async(file:PickedMedia)=>{if(lock.current)throw Error('Aguarde a operação atual.');await act(async()=>{const row=await runtime.directMedia(id,peer,file);setRows(await runtime.history(id));if(row.error)throw Error(row.error);setDirectStatus('Convite enviado. Toque em Transmitir diretamente no arquivo e peça ao contato para aceitar.');});}} onSend={async(file:PickedMedia)=>{if(lock.current)throw new Error('Aguarde a operação atual.');await act(async()=>{const row=await runtime.sendMedia(id,peer,file);setRows(await runtime.history(id));if(row.error)throw new Error(row.error);});}}/>:null}
 {ready&&runtime?<View style={st.composer}><TextInput value={draft} onChangeText={setDraft} maxLength={2000} editable={!busy} multiline placeholder="Mensagem" placeholderTextColor={C.muted} style={st.input}/><PrimaryButton title="Enviar" loading={busy} disabled={!draft.trim()} onPress={()=>void act(async()=>{const text=draft;try{const result=await runtime.send(id,peer,text);setDraft('');if(result.error)setError(result.error);}finally{setRows(await runtime.history(id));requestAnimationFrame(()=>scroll.current?.scrollToEnd({animated:true}));}})}/></View>:null}
 </KeyboardAvoidingView><MediaPreview value={preview} onClose={()=>setPreview(null)}/></Screen>;
}
const st=StyleSheet.create({messages:{padding:14,gap:10,paddingBottom:20},bubble:{maxWidth:'86%',borderRadius:16,padding:12,gap:4},mine:{alignSelf:'flex-end',backgroundColor:C.yellowSoft},theirs:{alignSelf:'flex-start',backgroundColor:C.field},composer:{flexDirection:'row',alignItems:'center',gap:8,padding:10,borderTopWidth:1,borderColor:C.border},input:{flex:1,minHeight:44,maxHeight:110,borderRadius:20,backgroundColor:C.field,paddingHorizontal:12,paddingVertical:10,color:C.ink,fontFamily:F.regular,fontSize:16}});
