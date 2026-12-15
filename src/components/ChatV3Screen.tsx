import {TEXT_SCALE,useSettings} from '@/lib/settings';
import {warmServer} from '@/lib/serverClock';
import {diag} from '@/lib/diagLog';
import type React from 'react';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {AppState,FlatList,Linking,KeyboardAvoidingView,Modal,Platform,Pressable,ScrollView,Text,TextInput,View,type NativeScrollEvent,type NativeSyntheticEvent} from 'react-native';
import {useRouter} from 'expo-router';
import {Image} from 'expo-image';
import {useAuth} from '@/context/AuthProvider';
import {GhostButton,PrimaryButton,PressScale,Screen,Sheet} from '@/components/ui';
import {Icon,type IconName} from '@/components/Icon';
import {Enter} from '@/components/Motion';
import {type ChatV3Runtime,type LocalChatMessage} from '@/lib/chatV3Runtime';
import {type Reply,HISTORY_PAGE,REACTIONS} from '@/lib/chatV3Core';
import {chatRuntime,chatDevice,takeOverHere,DeviceReplacedError,setOpenConversation} from '@/lib/chatV3Session';
import {sendDirect,receiveDirect} from '@/lib/p2pTransfer';
import {type MediaPointer} from '@/lib/mediaCrypto';
import {ChatCallPanel} from '@/components/ChatCallPanel';
import {AttachPanel,RECENT_COUNT,type AttachAction} from '@/components/AttachPanel';
import {VoiceButton} from '@/components/VoiceButton';
import {SwipeReply} from '@/components/SwipeReply';
import {pickMedia} from '@/lib/mediaPicker';
import {photoAccess,recentPhotos,readRecent,type PhotoAccess,type Recent} from '@/lib/recentPhotos';
import {watchAlbums,grantAlbum,type Album} from '@/lib/albums';
import * as Location from 'expo-location';
import {MediaPreview,type PreviewData} from '@/components/MediaPreview';
import {type PickedMedia} from '@/lib/mediaPicker';
import {seenText,watchSeen} from '@/lib/notificationState';
import {watchChatWake} from '@/lib/chatV3Wake';
import {type RemoteDevice} from '@/lib/chatV3Transport';
import {type CallMode} from '@/lib/callProtocol';
import {getAcceptedContact,watchPreferences,savePreferences,type Preferences} from '@/lib/chat';
import {watchRelationProfile} from '@/lib/social';
import {rememberPerson,recallPerson} from '@/lib/personCache';
import {friendlyError} from '@/lib/errors';
import {peerFromId} from '@/lib/chatIds';
import { F, useTheme, makeStyles } from '@/theme';
type Link={signingPublicKey:string;expiresAt:number};
type Remote={device:RemoteDevice;verified:boolean;code:string};
// Mensagem digitada que ainda não foi gravada no histórico cifrado (aparece na hora, como no WhatsApp).
type Outgoing={key:string;text:string;createdAt:number;failed?:string;reply?:Reply;media?:{mime:string};once?:boolean};
// Arquivos ainda subindo (por chave da bolha), para poder tentar de novo sem escolher outra vez.
const pendingFiles=new Map<string,PickedMedia>();
type Row={kind:'msg';row:LocalChatMessage}|{kind:'out';out:Outgoing};
const QUICK=['Oi! Tudo bem?','Bora se ver?','Onde você tá?'];
const MAPS=/https:\/\/maps\.google\.com\/\?q=-?\d{1,2}\.\d+,-?\d{1,3}\.\d+/;
// Só em memória (somem ao fechar o app): rascunho, última lista exibida e mensagens ainda saindo, por conversa.
const drafts=new Map<string,string>(),shownRows=new Map<string,LocalChatMessage[]>(),outboxes=new Map<string,Outgoing[]>();
// Quantas mensagens a conversa já mostra (cresce de HISTORY_PAGE em HISTORY_PAGE ao rolar para cima) e se há mais antigas.
const pageLimits=new Map<string,number>(),olderLeft=new Map<string,boolean>();
const REACTION_NAMES:{[e:string]:string}={'👍':'joinha','❤️':'coração','😂':'risada','😮':'surpresa','😢':'tristeza','🙏':'obrigado'};
type Page={rows:LocalChatMessage[];more:boolean};
function dayLabel(t:number){const d=new Date(t),now=new Date(),y=new Date();y.setDate(now.getDate()-1);if(d.toDateString()===now.toDateString())return 'Hoje';if(d.toDateString()===y.toDateString())return 'Ontem';return d.toLocaleDateString('pt-BR',{day:'2-digit',month:'short'});}
const hhmm=(t:number)=>new Date(t).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
const rowTime=(r:Row)=>r.kind==='msg'?r.row.createdAt:r.out.createdAt;
const rowKey=(r:Row)=>r.kind==='msg'?r.row.from+':'+r.row.id:r.out.key;
function withReaction(map:LocalChatMessage['reactions'],who:string,emoji:string){const next={...(map??{})};if(emoji)next[who]=emoji;else delete next[who];return Object.keys(next).length?next:undefined;}

// Conversa igual ao protótipo aprovado. Segurança: criptografia por aparelho; o aparelho do contato é confiado
// automaticamente na primeira vez (como no WhatsApp). Se a chave mudar depois, o envio trava e a pessoa é avisada.
export function ChatV3Screen({id,onArchive}:{id:string;onArchive:()=>void}){
  const { C, T } = useTheme(); const st = useSt();
 // Ao abrir a conversa o servidor já acorda (o 1º envio não espera os ~5 s de partida a frio).
 useEffect(()=>{void warmServer();},[]);
 const uid=useAuth().user?.uid??'',router=useRouter(),scale=TEXT_SCALE[useSettings().textSize];
 const guess=peerFromId(id,uid),cached=guess?recallPerson(guess):null;
 const [runtime,setRuntime]=useState<ChatV3Runtime|null>(null),[peer,setPeer]=useState(guess),[name,setName]=useState(cached?.profile.displayName??''),[photo,setPhoto]=useState<string|null>(cached?.profile.photoURL??null),[online,setOnline]=useState(false),[seen,setSeen]=useState(''),[device,setDevice]=useState<string|null>(null);
 const [rows,setRows]=useState<LocalChatMessage[]>(()=>shownRows.get(id)??[]),[historyReady,setHistoryReady]=useState(()=>shownRows.has(id)),[outbox,setOutbox]=useState<Outgoing[]>(()=>outboxes.get(id)??[]);
 const [remotes,setRemotes]=useState<Remote[]>([]),[links,setLinks]=useState<Link[]>([]),[own,setOwn]=useState<RemoteDevice[]>([]),[prefs,setPrefs]=useState<Preferences>({muted:false,archived:false});
 const [busy,setBusy]=useState(false),[fatal,setFatal]=useState(''),[error,setError]=useState(''),[syncError,setSyncError]=useState(''),[draft,setDraftState]=useState(()=>drafts.get(id)??''),[status,setStatus]=useState(''),[blocked,setBlocked]=useState(false),[synced,setSynced]=useState(false),[options,setOptions]=useState(false),[approval,setApproval]=useState(''),[retry,setRetry]=useState(0),[directStatus,setDirectStatus]=useState(''),[directProgress,setDirectProgress]=useState(0),[directConfirm,setDirectConfirm]=useState<string|null>(null),[preview,setPreview]=useState<PreviewData|null>(null);
 const [attach,setAttach]=useState(false),[call,setCall]=useState<{mode:CallMode;n:number}|null>(null),[showCodes,setShowCodes]=useState(false),[showDevices,setShowDevices]=useState(false),[replaced,setReplaced]=useState(false),[taking,setTaking]=useState(false),[farFromEnd,setFarFromEnd]=useState(false);
 const directAbort=useRef<AbortController|null>(null),lock=useRef(false),validity=useRef(0),list=useRef<FlatList<Row>>(null),mountedAt=useRef(Date.now());
 const syncing=useRef(false),again=useRef(false),maintained=useRef(false);
 const [photos,setPhotos]=useState<PhotoAccess>('undetermined'),[recents,setRecents]=useState<Recent[]>([]),[albumPick,setAlbumPick]=useState(false),[myAlbums,setMyAlbums]=useState<Album[]>([]),[askLocation,setAskLocation]=useState(false);
 // Promessa que resolve quando este aparelho e o contato estão prontos; quem envia espera por ela em vez de perder o toque.
 const readyRef=useRef<{promise:Promise<{rt:ChatV3Runtime;peer:string}>;resolve:(v:{rt:ChatV3Runtime;peer:string})=>void;reject:(e:unknown)=>void}|null>(null);
 const devFresh=useRef(false);
 const [replyTo,setReplyTo]=useState<Reply|null>(null),input=useRef<React.ComponentRef<typeof TextInput>>(null);
 const startReply=(r:LocalChatMessage)=>{setReplyTo({id:r.id,from:r.from,text:(r.text||(r.media?'Arquivo':'')).slice(0,200)});setAttach(false);input.current?.focus();};
 const setDraft=useCallback((v:string)=>{setDraftState(v);if(v)drafts.set(id,v);else drafts.delete(id);},[id]);
 const putOutbox=useCallback((fn:(o:Outgoing[])=>Outgoing[])=>{setOutbox(o=>{const next=fn(o);if(next.length)outboxes.set(id,next);else outboxes.delete(id);return next;});},[id]);
 const showRows=useCallback((next:LocalChatMessage[])=>{shownRows.set(id,next);setRows(next);setHistoryReady(true);},[id]);
 // Histórico paginado: só as últimas mensagens; rolar para cima carrega mais.
 const limit=useRef(pageLimits.get(id)??HISTORY_PAGE),[more,setMore]=useState(()=>olderLeft.get(id)??false),[loadingOlder,setLoadingOlder]=useState(false);
 const showPage=useCallback((p:Page)=>{showRows(p.rows);olderLeft.set(id,p.more);setMore(p.more);},[id,showRows]);
 const page=useCallback((rt:ChatV3Runtime)=>rt.historyPage(id,limit.current),[id]);
 // Só o banco local (sem rede): escrever, reagir e abrir a fila não esperam o servidor.
 const localRef=useRef<Promise<{rt:ChatV3Runtime;peer:string}>|null>(null);
 const [sel,setSel]=useState<{row:LocalChatMessage;top:number}|null>(null),[copyText,setCopyText]=useState(''),[onceNext,setOnceNext]=useState(false);

 useEffect(()=>{
  const g=++validity.current;let active=true;
  const valid=()=>active&&g===validity.current;
  let resolve!:(v:{rt:ChatV3Runtime;peer:string})=>void,reject!:(e:unknown)=>void;
  const promise=new Promise<{rt:ChatV3Runtime;peer:string}>((a,b)=>{resolve=a;reject=b;});promise.catch(()=>{});
  readyRef.current={promise,resolve,reject};
  setFatal('');setReplaced(false);setDevice(null);setSynced(false);setSyncError('');
  if(!uid||!id){setFatal('Conversa indisponível.');return;}
  // Em paralelo: confirmação da conversa no servidor, sessão criptográfica (reaproveitada) e histórico local.
  const contact=getAcceptedContact(id,uid).then(c=>{const other=c.from===uid?c.to:c.from;if(valid())setPeer(other);return other;});
  const local=chatRuntime(uid).then(async rt=>{if(!valid())return rt;setRuntime(rt);const h=await rt.historyPage(id,limit.current);if(valid())showPage(h);return rt;});
  const known=peerFromId(id,uid);
  const localReady=known?local.then(rt=>({rt,peer:known})):promise;localReady.catch(()=>{});localRef.current=localReady;
  const dev=chatDevice(uid).then(d=>{if(valid())setDevice(d.deviceId);return d;});
  Promise.all([local,contact,dev]).then(([rt,other])=>{if(valid())resolve({rt,peer:other});}).catch(e=>{
   if(!valid())return;reject(e);
   if(e instanceof DeviceReplacedError){setReplaced(true);return;}
   setFatal(friendlyError(e));
  });
  return()=>{active=false;++validity.current;directAbort.current?.abort();reject(new Error('Conversa fechada.'));};
 },[uid,id,retry,showPage]);
 useEffect(()=>{
  if(!peer)return;let live=true;
  // Cache do Firestore não derruba a conversa: só a resposta do servidor muda o estado.
  const stop=watchRelationProfile(peer,p=>{if(!live)return;setBlocked(!p);if(p){setName(p.displayName);setPhoto(p.photoURL);rememberPerson(peer,{profile:p});}},()=>{if(live)setBlocked(true);},()=>{});
  return()=>{live=false;stop();};
 },[peer]);
 useEffect(()=>{setOpenConversation(id);return()=>setOpenConversation(null);},[id]);
 useEffect(()=>{if(!uid||!id)return;return watchPreferences(uid,id,setPrefs,e=>setError(friendlyError(e)));},[uid,id]);
 useEffect(()=>{if(blocked){directAbort.current?.abort();setPreview(null);}const sub=AppState.addEventListener('change',s=>{if(s!=='active')directAbort.current?.abort();});return()=>sub.remove();},[blocked]);
 useEffect(()=>{setOnline(false);setSeen('');if(!peer)return;return watchSeen(peer,v=>{setOnline(v.online);setSeen(seenText(v));});},[peer]);
 async function update(rt:ChatV3Runtime,other:string){
  const g=validity.current;
  if(!maintained.current){await rt.maintain();maintained.current=true;}
  // Ao abrir a conversa, busca os aparelhos do contato de novo; nas sincronizações seguintes usa o cache.
  const found=await rt.peerDevices(other,id,!devFresh.current);devFresh.current=true;
  // Confiança automática no primeiro uso. verify() fixa a chave; se mudar depois, verified()/verify() lançam erro e o envio fica bloqueado.
  for(const d of found)if(d.identity&&!await rt.verified(other,d))await rt.verify(other,d);
  const next=await Promise.all(found.map(async d=>({device:d,verified:await rt.verified(other,d),code:d.identity?await rt.safetyCode(other,d,id):''})));
  if(g!==validity.current)return;setRemotes(next);
  // Receber e enviar a fila são independentes: uma falha ao receber não pode prender as mensagens no relógio.
  let failure:unknown=null;
  try{await rt.receive(id,other);}catch(e){failure=e;}
  // Mensagens na fila (contato ainda sem aparelho pronto ou rede caiu) saem sozinhas assim que der.
  try{await rt.flushPending(id);}catch(e){failure=failure??e;}
  const history=await page(rt);
  if(g===validity.current){showPage(history);setSynced(true);}
  if(failure)throw failure;
 }
 // Sincronização em segundo plano: nunca bloqueia o envio, nunca apaga a lista; se falhar, mostra um aviso discreto.
 const sync=useCallback(()=>{
  const r=readyRef.current;if(!r)return;
  if(syncing.current){again.current=true;return;}
  syncing.current=true;const g=validity.current;
  void r.promise.then(({rt,peer:other})=>update(rt,other)).then(()=>{if(g===validity.current)setSyncError('');},e=>{diag('chat.sync',false,undefined,(e as {status?:number})?.status??String((e as Error)?.name??'erro'));if(g===validity.current&&!(e instanceof DeviceReplacedError))setSyncError(friendlyError(e));}).finally(()=>{syncing.current=false;if(again.current&&g===validity.current){again.current=false;sync();}});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[id]);
 useEffect(()=>{
  if(!runtime||!device||!peer||blocked)return;
  const tick=()=>{if(AppState.currentState==='active'||Platform.OS==='web')sync();};
  tick();const timer=setInterval(tick,30000);
  const wake=watchChatWake(uid,tick,()=>{});
  const sub=AppState.addEventListener('change',state=>{if(state==='active')tick();});
  return()=>{clearInterval(timer);wake();sub.remove();};
 },[runtime,device,peer,blocked,id,uid,sync]);
 async function act(fn:()=>Promise<void>,visible=true){
  if(lock.current)return;lock.current=true;const g=validity.current;if(visible)setBusy(true);setError('');
  try{await fn();}catch(e){if(g===validity.current)setError(friendlyError(e));}finally{lock.current=false;if(g===validity.current)setBusy(false);}
 }
 async function takeOver(){setTaking(true);try{await takeOverHere(uid);setRetry(v=>v+1);}catch(e){setFatal(friendlyError(e));}finally{setTaking(false);}}
 async function refreshDevices(){if(!runtime)return;const a=await runtime.listOwnDevices(),b=await runtime.listLinks();setOwn(a.devices);setLinks(b.links);}
 async function preference(p:Preferences){await savePreferences(uid,id,p);setPrefs(p);}
 async function transfer(media:MediaPointer,send:boolean){if(!runtime||directAbort.current)return;const control=new AbortController();directAbort.current=control;setDirectConfirm(null);setDirectProgress(0);setDirectStatus(send?'Aguardando aceite no outro aparelho…':'Conectando ao outro aparelho…');try{await (send?sendDirect(runtime,id,peer,media,control.signal,setDirectProgress):receiveDirect(runtime,id,peer,media,control.signal,setDirectProgress));setDirectStatus('Transferência direta concluída.');}catch(e){setDirectStatus(friendlyError(e));}finally{directAbort.current=null;}}
 // Envio: a bolha aparece na hora com relógio; só vira "enviada" depois que o servidor aceitou o envelope cifrado.
 // Cada toque é uma mensagem própria; o núcleo cifra e envia em fila, na ordem.
 async function deliver(item:Outgoing){
  const r=localRef.current,g=validity.current;if(!r)return;
  putOutbox(o=>o.map(x=>x.key===item.key?{...x,failed:undefined}:x));
  try{
   // Só espera o banco local abrir: a mensagem é gravada (fila persistida) antes de sumir da caixa de saída da tela.
   const {rt,peer:other}=await r;
   await rt.send(id,other,item.text,item.reply);
   // Já está no histórico local (relógio); a entrega roda em segundo plano e a tela atualiza quando terminar.
   if(g===validity.current)showPage(await page(rt));
   putOutbox(o=>o.filter(x=>x.key!==item.key));
   void rt.settled().then(()=>page(rt)).then(h=>{if(g===validity.current)showPage(h);}).catch(()=>{});
  }catch(e){putOutbox(o=>o.map(x=>x.key===item.key?{...x,failed:friendlyError(e)}:x));}
 }
 function send(text:string){
  const body=text.trim();if(!body)return;
  const item:Outgoing={key:'out:'+Date.now()+':'+Math.random().toString(36).slice(2),text:body,createdAt:Date.now(),...(replyTo?{reply:replyTo}:{})};setReplyTo(null);
  putOutbox(o=>[...o,item]);setDraft('');
  requestAnimationFrame(()=>list.current?.scrollToOffset({offset:0,animated:true}));
  void deliver(item);
 }
 // Painel de anexos do protótipo: Câmera, Galeria, Álbum, Local e as 8 fotos mais recentes.
 async function loadRecents(ask:boolean){try{const a=await photoAccess(ask);setPhotos(a);if(a==='granted')setRecents(await recentPhotos(RECENT_COUNT));}catch{setPhotos('denied');}}
 useEffect(()=>{if(attach)void loadRecents(false);},[attach]);
 useEffect(()=>{if(!albumPick||!uid)return;return watchAlbums(uid,setMyAlbums,e=>setError(friendlyError(e)));},[albumPick,uid]);
 function sendFile(file:PickedMedia|null,once=false){
  if(!file)return;setAttach(false);setOnceNext(false);
  const asOnce=once&&file.mime.startsWith('image/');
  // Igual ao texto: a bolha aparece na hora ("Enviando…") e vários arquivos podem subir ao mesmo tempo.
  const item:Outgoing={key:'file:'+Date.now()+':'+Math.random().toString(36).slice(2),text:asOnce?'Foto · visualização única':file.mime.startsWith('image/')?'Foto':file.mime.startsWith('audio/')?'Mensagem de voz':file.mime.startsWith('video/')?'Vídeo':file.name||'Arquivo',createdAt:Date.now(),media:{mime:file.mime},...(asOnce?{once:true}:{})};
  pendingFiles.set(item.key,file);putOutbox(o=>[...o,item]);
  requestAnimationFrame(()=>list.current?.scrollToOffset({offset:0,animated:true}));
  void uploadFile(item);
 }
 async function uploadFile(item:Outgoing){
  const r=readyRef.current,g=validity.current,file=pendingFiles.get(item.key);if(!r||!file)return;
  putOutbox(o=>o.map(x=>x.key===item.key?{...x,failed:undefined}:x));
  try{
   const {rt,peer:other}=await r.promise;const row=await rt.sendMedia(id,other,file,null,!!item.once);
   if(g===validity.current)showPage(await page(rt));
   pendingFiles.delete(item.key);putOutbox(o=>o.filter(x=>x.key!==item.key));
   if(row.error&&g===validity.current)setSyncError(row.error);
  }catch(e){putOutbox(o=>o.map(x=>x.key===item.key?{...x,failed:friendlyError(e)}:x));}
 }
 // Reação: segurar a mensagem abre a barra de emojis; tocar no mesmo emoji (ou na reação embaixo do balão) remove.
 async function react(row:LocalChatMessage,emoji:string){
  setSel(null);const r=localRef.current,g=validity.current;if(!r)return;
  const next=row.reactions?.[uid]===emoji?'':emoji;
  // Na hora na tela; o banco e o contato seguem em seguida.
  showRows(rows.map(x=>x.id===row.id&&x.from===row.from?{...x,reactions:withReaction(x.reactions,uid,next)}:x));
  try{const {rt,peer:other}=await r;await rt.react(id,other,{id:row.id,from:row.from},next);if(g===validity.current)showPage(await page(rt));}
  catch(e){if(g===validity.current)setError(friendlyError(e));}
 }
 // Foto única: baixa, mostra uma vez e o aparelho apaga o acesso; a bolha vira "Foto aberta".
 function openOnce(row:LocalChatMessage){
  setSel(null);
  void act(async()=>{const rt=runtime!;const f=await rt.openOnce(id,row.from,row.id);setPreview({...f,once:true});showPage(await page(rt));});
 }
 async function loadOlder(){
  if(!runtime||!more||loadingOlder)return;setLoadingOlder(true);const g=validity.current;
  try{limit.current+=HISTORY_PAGE;pageLimits.set(id,limit.current);const p=await page(runtime);if(g===validity.current)showPage(p);}
  catch(e){if(g===validity.current)setSyncError(friendlyError(e));}
  finally{setLoadingOlder(false);}
 }
 function onAttach(a:AttachAction){
  if(a==='camera'||a==='gallery')void pickMedia(a).then(f=>sendFile(f,onceNext)).catch(e=>setError(friendlyError(e)));
  else if(a==='album'){setAttach(false);setAlbumPick(true);}
  else {setAttach(false);setAskLocation(true);}
 }
 async function shareAlbum(a:Album){
  setAlbumPick(false);
  await act(async()=>{const r=readyRef.current;if(!r)throw Error('Conversa indisponível.');const {peer:other}=await r.promise;await grantAlbum(uid,a.id,other,7);});
  send('🔒 Liberei o álbum "'+a.title+'" para você por 7 dias. Veja em Álbuns › Comigo.');
 }
 async function sendLocation(){
  setAskLocation(false);
  await act(async()=>{
   const p=await Location.requestForegroundPermissionsAsync();if(!p.granted)throw Error('Permita a localização para enviar onde você está.');
   const pos=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});
   send('📍 Minha localização agora: https://maps.google.com/?q='+pos.coords.latitude.toFixed(5)+','+pos.coords.longitude.toFixed(5));
  });
 }
 const ready=!!runtime&&!!device&&!blocked&&remotes.length>0&&remotes.every(d=>d.verified);
 const waitingPeer=!!device&&synced&&!blocked&&remotes.length===0;
 const presence=blocked?'Conversa indisponível':seen||(prefs.muted?'Silenciada':'Conversa protegida');
 const canWrite=!replaced&&!blocked;
 const menu:[IconName,string,()=>void,boolean?][]=[
  ['phone','Ligar por áudio',()=>{setOptions(false);setCall({mode:'audio',n:Date.now()});}],
  [prefs.muted?'bell':'belloff',prefs.muted?'Reativar avisos':'Silenciar',()=>{setOptions(false);void act(()=>preference({...prefs,muted:!prefs.muted}));}],
  ['albums',prefs.archived?'Desarquivar':'Arquivar',()=>{setOptions(false);void act(()=>preference({...prefs,archived:!prefs.archived}));}],
  ['key','Código de segurança',()=>{setOptions(false);setShowCodes(true);}],
  ['devices','Meus aparelhos',()=>{setOptions(false);setShowDevices(true);void act(refreshDevices);}],
  ['revoke','Histórico anterior',()=>{setOptions(false);onArchive();}],
 ];
 // Lista invertida (mais nova embaixo, virtualizada): o teclado e as novas mensagens não fazem a conversa pular.
 const data=useMemo<Row[]>(()=>{
  if(blocked)return [];
  const all:Row[]=[...rows.map(row=>({kind:'msg' as const,row})),...outbox.map(out=>({kind:'out' as const,out}))];
  return all.sort((a,b)=>rowTime(a)-rowTime(b)).reverse();
 },[rows,outbox,blocked]);
 const onScroll=(e:NativeSyntheticEvent<NativeScrollEvent>)=>{const far=e.nativeEvent.contentOffset.y>400;if(far!==farFromEnd)setFarFromEnd(far);};
 function renderRow({item,index}:{item:Row;index:number}){
  const older=data[index+1],day=dayLabel(rowTime(item)),showDay=!older||dayLabel(rowTime(older))!==day;
  const fresh=rowTime(item)>mountedAt.current;
  if(item.kind==='out'){const o=item.out;return <View>
   {showDay?<Text style={st.day}>{day}</Text>:null}
   <Enter kind={fresh?'up':'fade'} duration={fresh?260:1} style={[st.line,{justifyContent:'flex-end'}]}><View style={[st.bubble,st.cap,st.mine]}>
    {o.reply?<View style={[st.quote,st.quoteMine]}><Text style={st.quoteName} numberOfLines={1}>{o.reply.from===uid?'Você':name||'Contato'}</Text><Text style={st.quoteText} numberOfLines={2}>{o.reply.text}</Text></View>:null}
    <View style={st.textRow}>{o.media?<View style={{flexDirection:'row',alignItems:'center',gap:8}}><Icon name={o.media.mime.startsWith('image/')?'img':o.media.mime.startsWith('audio/')?'mic':o.media.mime.startsWith('video/')?'video':'file'} size={18}/><Text style={st.text}>{o.text}</Text>{o.failed?null:<Text style={st.waiting}>Enviando…</Text>}</View>:<Text style={[st.text,scale!==1?{fontSize:16*scale,lineHeight:22*scale}:null]} selectable>{o.text}</Text>}<View style={st.meta}><Text style={[st.time,{color:C.amberInk}]}>{hhmm(o.createdAt)}</Text><Icon name={o.failed?'info':'clock'} size={14} color={o.failed?C.danger:C.amberInk} stroke={2.2}/></View></View>
    {o.failed?<Pressable onPress={()=>void (o.media?uploadFile(o):deliver(o))} accessibilityRole="button"><Text style={st.retry}>Não enviada · {o.failed} · tocar para repetir</Text></Pressable>:null}
   </View></Enter></View>;}
  const row=item.row,mine=row.from===uid;
  const reactionText=[...new Set(Object.values(row.reactions??{}))].join(''),reacted=!!reactionText;
  return <View>
  {showDay?<Text style={st.day}>{day}</Text>:null}
  <Enter kind={fresh?'up':'fade'} duration={fresh?260:1} style={[st.line,mine?{justifyContent:'flex-end'}:null]}>
  <SwipeReply style={st.swipe} onReply={()=>startReply(row)}><View style={reacted?{paddingBottom:20}:null}>
  <Pressable onLongPress={e=>setSel({row,top:e.nativeEvent.pageY})} delayLongPress={350} onPress={row.once&&!mine&&!row.opened&&row.media?()=>openOnce(row):undefined} accessibilityHint="Segure para reagir">
  {row.once?<View style={[st.once,row.opened?st.onceOpened:null]} accessibilityLabel={row.opened?'Foto aberta':mine?'Foto de visualização única enviada':'Foto de visualização única. Toque para ver'}>
   <Icon name={row.opened?'eye':'img'} size={22} color="#FFFFFF" stroke={2}/>
   <Text style={st.onceTitle}>{row.opened?'Foto aberta':'Foto · visualização única'}</Text>
   {row.opened?null:<Text style={st.onceTitle}>{mine?(row.status==='pending'?'Enviando…':'Enviada'):'Toque para ver'}</Text>}
   {row.opened?null:<Text style={st.onceSub}>Print bloqueado</Text>}
   <View style={st.onceMeta}><Text style={st.onceTime}>{hhmm(row.createdAt)}</Text>{mine?<Icon name={row.status==='pending'?'clock':row.status==='delivered'?'checks':'check'} size={row.status==='delivered'?16:14} color="#E5E7EB" stroke={2.2}/>:null}</View>
  </View>:<View style={[st.bubble,mine?st.mine:st.theirs]}>
   {row.reply?<View style={[st.quote,mine?st.quoteMine:null]}><Text style={st.quoteName} numberOfLines={1}>{row.reply.from===uid?'Você':name||'Contato'}</Text><Text style={st.quoteText} numberOfLines={2}>{row.reply.text}</Text></View>:null}
   {row.media?<View style={{gap:8}}><View style={st.fileRow}><View style={st.fileIcon}><Icon name={row.media.mime.startsWith('image/')?'img':row.media.mime.startsWith('audio/')?'mic':row.media.mime.startsWith('video/')?'video':'file'} size={20}/></View><View style={{flex:1}}><Text style={st.fileName} numberOfLines={1}>{row.media.name||'Arquivo'}</Text><Text style={st.fileMeta}>{Math.ceil(row.media.bytes/1024)} KB{row.media.transport==='p2p'?' · direto':''}</Text></View></View>
    <View style={st.fileActions}><SmallBtn label="Abrir" onPress={()=>void act(async()=>{const bytes=await runtime!.downloadMedia(row.media!);setPreview({data:bytes,name:row.media!.name,mime:row.media!.mime});})}/>
    {row.media.transport==='p2p'?<><SmallBtn label={mine?'Transmitir':'Receber'} onPress={()=>setDirectConfirm(row.media!.mediaId)}/><SmallBtn label="Apagar cópia" onPress={()=>void act(async()=>{await runtime!.removeDirectLocal(row.media!);setStatus('Cópia local apagada.');})}/></>:null}
    {mine&&row.media.transport!=='p2p'?<SmallBtn label="Remover do servidor" onPress={()=>void act(async()=>{await runtime!.removeMedia(row.media!);setStatus('Arquivo removido do servidor. Cópias salvas não são apagadas.');})}/>:null}</View>
    {directConfirm===row.media.mediaId?<View style={{gap:6}}><Text style={st.fileMeta}>O outro aparelho precisa estar com a conversa aberta. A conexão direta pode revelar seu IP ao contato.</Text><SmallBtn label="Confirmar conexão direta" onPress={()=>void transfer(row.media!,mine)}/></View>:null}</View>:null}
   {row.text?<View style={st.textRow}><Text style={[st.text,scale!==1?{fontSize:16*scale,lineHeight:22*scale}:null,MAPS.test(row.text)?st.link:null]} onPress={MAPS.test(row.text)?()=>{const m=row.text.match(MAPS);if(m)void Linking.openURL(m[0]);}:undefined}>{row.text}</Text><View style={st.meta}><Text style={[st.time,mine?{color:C.amberInk}:null]}>{hhmm(row.createdAt)}</Text>{mine?<Icon name={row.status==='pending'?'clock':row.status==='delivered'?'checks':'check'} size={row.status==='delivered'?16:14} color={row.status==='pending'?C.amberInk:C.ink} stroke={2.2}/>:null}</View></View>:<View style={[st.meta,{alignSelf:'flex-end'}]}><Text style={st.time}>{hhmm(row.createdAt)}</Text></View>}
  </View>}</Pressable>
   {reacted?<Pressable onPress={()=>{if(row.reactions?.[uid])void react(row,row.reactions[uid]);}} style={[st.reaction,mine?{right:10}:{left:10}]} accessibilityRole="button" accessibilityLabel={row.reactions?.[uid]?'Remover reação '+row.reactions[uid]:'Reação '+reactionText}><Text style={st.reactionText}>{reactionText}</Text></Pressable>:null}
   </View>
   {row.status==='pending'&&row.waiting&&!row.error?<Text style={st.waiting}>Vai ser entregue quando {name||'o contato'} abrir o FERV</Text>:null}
   {row.status==='pending'&&row.error?<Pressable onPress={()=>void act(async()=>{await runtime!.retry(id,row.id);showPage(await page(runtime!));},false)} accessibilityRole="button"><Text style={st.waiting}>Tentando de novo… · tocar para enviar agora</Text></Pressable>:null}
  </SwipeReply></Enter></View>;
 }
 const empty=historyReady&&!data.length&&!blocked;
 return <Screen edges={['top','bottom']}>
 <View style={st.header}>
  <PressScale onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)/conversas')} label="Voltar" style={st.icon}><Icon name="back" size={26} stroke={2.2}/></PressScale>
  <Pressable onPress={()=>peer&&router.push({pathname:'/pessoa/[uid]',params:{uid:peer}})} style={st.who} accessibilityRole="button" accessibilityLabel={'Ver perfil de '+(name||'contato')}>
   <View>{photo?<Image source={{uri:photo}} style={st.avatar} contentFit="cover" transition={150}/>:<View style={[st.avatar,st.noPhoto]}><Icon name="user" size={22} color={C.muted}/></View>}{online?<View style={st.dot}/>:null}</View>
   <View style={{flex:1,minWidth:0}}>{name?<Text style={st.name} numberOfLines={1}>{name}</Text>:<View style={st.namePh}/>}<Text style={[st.presence,online?{color:C.onlineText,fontFamily:F.bold}:null]} numberOfLines={1}>{presence}</Text></View>
  </Pressable>
  <PressScale onPress={()=>setCall({mode:'video',n:Date.now()})} disabled={!ready} label="Chamada de vídeo" style={[st.icon,!ready?{opacity:.4}:null]}><Icon name="video" size={24}/></PressScale>
  <PressScale onPress={()=>setOptions(v=>!v)} label="Mais opções" style={[st.more,options?{backgroundColor:C.field}:null]}><View style={st.dots}>{[0,1,2].map(i=><View key={i} style={st.dotSm}/>)}</View></PressScale>
 </View>
 {options?<><Pressable style={st.backdrop} onPress={()=>setOptions(false)} accessibilityLabel="Fechar menu"/><View style={st.menuAnchor}><Enter kind="drop" style={st.menu}>{menu.map(([icon,label,run],i)=><Enter key={label} kind="rise" delay={i*35}><Pressable onPress={run} style={({pressed})=>[st.menuItem,pressed?{backgroundColor:C.yellowSoft}:null]} accessibilityRole="menuitem"><View style={st.menuIcon}><Icon name={icon} size={18}/></View><Text style={st.menuText}>{label}</Text></Pressable></Enter>)}</Enter></View></>:null}
 {runtime&&device?<ChatCallPanel runtime={runtime} requestId={id} peer={peer} name={name} remotes={remotes} ready={ready} disabled={busy||!!directAbort.current} request={call} hideButtons/>:null}
 {/* Android edge-to-edge: a janela não encolhe com o teclado, então o padding mantém o campo logo acima dele. */}
 <KeyboardAvoidingView behavior="padding" style={{flex:1}}>
 <View style={st.notices}>
 {fatal?<Enter kind="drop" style={st.alert}><Text style={st.alertText}>{fatal}</Text><PressScale onPress={()=>setRetry(v=>v+1)} label="Tentar novamente" style={st.alertBtn}><Text style={st.alertBtnText}>Tentar novamente</Text></PressScale></Enter>:null}
 {error?<Enter kind="drop" style={st.alert}><Text style={st.alertText}>{error}</Text><PressScale onPress={()=>setError('')} label="Fechar aviso" style={st.alertBtn}><Text style={st.alertBtnText}>OK</Text></PressScale></Enter>:null}
 {syncError&&!fatal?<Pressable onPress={sync} accessibilityRole="button"><Text style={st.system}>Sem sincronizar agora ({syncError}). Tocar para tentar de novo.</Text></Pressable>:null}
 {status?<Text style={st.system}>{status}</Text>:null}
 {directStatus?<View style={st.alert}><Text style={st.alertText}>{directStatus} {Math.round(directProgress*100)}%</Text>{directAbort.current?<GhostButton title="Cancelar" onPress={()=>directAbort.current?.abort()}/>:null}</View>:null}
 {replaced?<Enter kind="up" style={st.card}><Text style={st.cardTitle}>Suas conversas estão em outro celular</Text><Text style={st.cardText}>Usar aqui desativa o outro celular. O histórico salvo só neste celular será apagado.</Text><PrimaryButton title="Usar neste celular" loading={taking} onPress={()=>void takeOver()}/></Enter>:null}
 {waitingPeer?<Text style={st.system}>{name||'O contato'} ainda não abriu a nova versão do FERV. A mensagem sai assim que abrir.</Text>:null}
 </View>
 {empty?<View style={{flex:1}}>{!fatal&&!replaced?<Enter kind="fade"><Text style={st.emptyChat}>Conversa protegida. Diga um oi! 👋</Text></Enter>:null}</View>
 :<FlatList ref={list} inverted data={data} keyExtractor={rowKey} renderItem={renderRow} style={{flex:1}} contentContainerStyle={st.messages} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" onScroll={onScroll} scrollEventThrottle={64} initialNumToRender={20} maxToRenderPerBatch={20} windowSize={11}
   onEndReached={()=>void loadOlder()} onEndReachedThreshold={0.4}
   ListFooterComponent={(!historyReady||loadingOlder)&&!fatal?<Text style={[st.system,{marginVertical:8}]}>Carregando mensagens…</Text>:undefined}/>}
 {farFromEnd?<PressScale onPress={()=>list.current?.scrollToOffset({offset:0,animated:true})} label="Ir para o fim" style={st.toEnd}><View style={{transform:[{rotate:'-90deg'}]}}><Icon name="back" size={20} stroke={2.4}/></View></PressScale>:null}
 {canWrite?<View style={st.composerWrap}>
  {replyTo?<Enter kind="up" duration={160} style={st.replyBar}><View style={{flex:1}}><Text style={st.quoteName} numberOfLines={1}>Respondendo {replyTo.from===uid?'a você':name||'contato'}</Text><Text style={st.quoteText} numberOfLines={1}>{replyTo.text}</Text></View><PressScale onPress={()=>setReplyTo(null)} label="Cancelar resposta" style={st.replyX}><Icon name="x" size={16} stroke={2.4}/></PressScale></Enter>:null}
  {empty&&!draft?<ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={st.quick}>{QUICK.map((q,i)=><Enter key={q} kind="up" delay={i*40}><PressScale onPress={()=>send(q)} label={q} style={st.quickChip}><Text style={st.quickText}>{q}</Text></PressScale></Enter>)}</ScrollView>:null}
  <View style={st.composer}>
   <PressScale onPress={()=>setAttach(v=>!v)} label={attach?'Fechar anexos':'Anexar'} style={st.icon}><Icon name={attach?'x':'plus'} size={26} stroke={2.2}/></PressScale>
   <View style={st.inputBox}><Icon name="smile" size={22} color={C.text2}/><TextInput ref={input} value={draft} onChangeText={setDraft} maxLength={2000} multiline placeholder="Mensagem" placeholderTextColor={C.muted} style={st.input} onFocus={()=>setAttach(false)} accessibilityLabel="Mensagem"/></View>
   {draft.trim()?<Enter kind="pop"><PressScale onPress={()=>send(draft)} label="Enviar" style={st.sendBtn}><Icon name="send" size={22} stroke={2.2} color={C.onYellow}/></PressScale></Enter>
   :<VoiceButton disabled={false} onError={setError} onSend={async f=>{sendFile(f);}}/>}
  </View>
  {attach?<AttachPanel recents={recents} photosPermission={photos} onAction={onAttach} once={onceNext} onToggleOnce={()=>setOnceNext(v=>!v)} onPickRecent={rid=>void readRecent(rid).then(f=>sendFile(f,onceNext)).catch(e=>setError(friendlyError(e)))} onAskPhotos={()=>{if(photos==='denied')void Linking.openSettings();else void loadRecents(true);}} onClose={()=>setAttach(false)}/>:null}
 </View>:null}
 </KeyboardAvoidingView>
 <Modal visible={showCodes} transparent animationType="slide" onRequestClose={()=>setShowCodes(false)}><Pressable style={st.sheetBg} onPress={()=>setShowCodes(false)}/><View style={st.sheet}><View style={st.grip}/><Text style={st.sheetTitle}>Código de segurança</Text><Text style={st.cardText}>Opcional: compare com {name} pessoalmente. Se os números forem iguais, ninguém está no meio da conversa. Se a chave do contato mudar, a conversa trava e avisa.</Text>{remotes.map(r=><Text key={r.device.deviceId} selectable style={st.code}>{r.code||'Sem chave publicada'}</Text>)}{!remotes.length?<Text style={st.cardText}>O contato ainda não ativou a conversa protegida.</Text>:null}<GhostButton title="Fechar" onPress={()=>setShowCodes(false)}/></View></Modal>
 <Modal visible={showDevices} transparent animationType="slide" onRequestClose={()=>setShowDevices(false)}><Pressable style={st.sheetBg} onPress={()=>setShowDevices(false)}/><View style={st.sheet}><View style={st.grip}/><Text style={st.sheetTitle}>Meus aparelhos</Text><ScrollView style={{maxHeight:420}} contentContainerStyle={{gap:10}}>
  {own.map(d=><View key={d.deviceId} style={{gap:6}}><Text style={T.body}>{d.deviceId===device?'Este aparelho':'Aparelho '+d.deviceId.slice(0,8)} · {new Date(d.createdAt).toLocaleDateString('pt-BR')}</Text>{d.deviceId!==device?(approval==='revoke:'+d.deviceId?<PrimaryButton title="Confirmar remoção" loading={busy} onPress={()=>void act(async()=>{await runtime!.revoke(d.deviceId);setApproval('');await refreshDevices();})}/>:<GhostButton danger title="Remover aparelho" onPress={()=>setApproval('revoke:'+d.deviceId)}/>):null}</View>)}
  {links.length?<Text style={T.label}>Pedidos de vinculação</Text>:null}
  {links.map(l=><View key={l.signingPublicKey} style={{gap:6}}><Text selectable style={T.small}>{l.signingPublicKey}</Text>{approval===l.signingPublicKey?<PrimaryButton title="Códigos conferem, vincular" loading={busy} onPress={()=>void act(async()=>{await runtime!.approveLink(l.signingPublicKey);setApproval('');await refreshDevices();})}/>:<GhostButton title="Comparar e aprovar" onPress={()=>setApproval(l.signingPublicKey)}/>}</View>)}
 </ScrollView><GhostButton title="Fechar" onPress={()=>setShowDevices(false)}/></View></Modal>
 <Sheet open={albumPick} onClose={()=>setAlbumPick(false)} title="Liberar um álbum">
  <Text style={st.cardText}>{name||'O contato'} poderá ver o álbum por 7 dias. Você pode tirar o acesso em Álbuns.</Text>
  {!myAlbums.length?<Text style={st.cardText}>Você ainda não tem álbuns. Crie um na aba Álbuns.</Text>:null}
  <ScrollView style={{maxHeight:320}} contentContainerStyle={{gap:8}}>{myAlbums.map(a=><PressScale key={a.id} onPress={()=>void shareAlbum(a)} label={'Liberar '+a.title} style={st.albumRow}><Icon name="lock" size={20}/><Text style={st.menuText} numberOfLines={1}>{a.title}</Text></PressScale>)}</ScrollView>
 </Sheet>
 <Sheet open={askLocation} onClose={()=>setAskLocation(false)} title="Enviar localização">
  <Text style={st.cardText}>Envia a sua localização exata de agora para {name||'o contato'}, só nesta conversa.</Text>
  <PrimaryButton title="Enviar localização atual" loading={busy} onPress={()=>void sendLocation()}/>
 </Sheet>
 <Modal visible={!!sel} transparent animationType="fade" onRequestClose={()=>setSel(null)}>
  <Pressable style={st.selBg} onPress={()=>setSel(null)} accessibilityLabel="Fechar"/>
  {sel?<View pointerEvents="box-none" style={[st.selWrap,{top:Math.max(80,sel.top-130),alignItems:sel.row.from===uid?'flex-end':'flex-start'}]}>
   <Enter kind="pop" duration={160} style={st.reactBar}><View accessibilityRole="toolbar" accessibilityLabel="Reagir à mensagem" style={{flexDirection:'row'}}>{REACTIONS.map(e=>{const on=sel.row.reactions?.[uid]===e;return <Pressable key={e} onPress={()=>void react(sel.row,e)} style={[st.reactBtn,on?{backgroundColor:C.yellowSoft}:null]} accessibilityRole="button" accessibilityLabel={'Reagir com '+REACTION_NAMES[e]} accessibilityState={{selected:on}}><Text style={st.reactEmoji}>{e}</Text></Pressable>;})}</View></Enter>
   <Enter kind="rise" delay={40} style={st.selMenu}>
    {sel.row.once&&sel.row.from!==uid&&!sel.row.opened&&sel.row.media?<Pressable onPress={()=>openOnce(sel.row)} style={({pressed})=>[st.menuItem,pressed?{backgroundColor:C.yellowSoft}:null]} accessibilityRole="menuitem"><View style={st.menuIcon}><Icon name="eye" size={18}/></View><Text style={st.menuText}>Ver foto</Text></Pressable>:null}
    <Pressable onPress={()=>{const r=sel.row;setSel(null);startReply(r);}} style={({pressed})=>[st.menuItem,pressed?{backgroundColor:C.yellowSoft}:null]} accessibilityRole="menuitem"><View style={st.menuIcon}><Icon name="reply" size={18}/></View><Text style={st.menuText}>Responder</Text></Pressable>
    {sel.row.text&&!sel.row.once&&!sel.row.media?<Pressable onPress={()=>{setCopyText(sel.row.text);setSel(null);}} style={({pressed})=>[st.menuItem,pressed?{backgroundColor:C.yellowSoft}:null]} accessibilityRole="menuitem"><View style={st.menuIcon}><Icon name="file" size={18}/></View><Text style={st.menuText}>Copiar texto</Text></Pressable>:null}
   </Enter>
  </View>:null}
 </Modal>
 <Sheet open={!!copyText} onClose={()=>setCopyText('')} title="Copiar texto">
  <Text style={st.cardText}>Segure o texto abaixo para selecionar e copiar.</Text>
  <ScrollView style={{maxHeight:320}}><Text selectable style={st.copyBox}>{copyText}</Text></ScrollView>
  <GhostButton title="Fechar" onPress={()=>setCopyText('')}/>
 </Sheet>
 <MediaPreview value={preview} onClose={()=>setPreview(null)}/></Screen>;
}
function SmallBtn({label,onPress}:{label:string;onPress:()=>void}){
  const st = useSt();return <PressScale onPress={onPress} label={label} style={st.small}><Text style={st.smallText}>{label}</Text></PressScale>;}
const useSt=makeStyles(({ C }) => ({
 header:{paddingTop:14,paddingBottom:8,paddingHorizontal:6,flexDirection:'row',alignItems:'center',gap:6,borderBottomWidth:1,borderColor:C.line},
 icon:{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center'},
 more:{width:40,height:44,borderRadius:20,alignItems:'center',justifyContent:'center'},
 dots:{gap:3,alignItems:'center'},dotSm:{width:4,height:4,borderRadius:2,backgroundColor:C.ink},
 who:{flex:1,minWidth:0,flexDirection:'row',alignItems:'center',gap:10},
 avatar:{width:44,height:44,borderRadius:22,backgroundColor:C.field},noPhoto:{alignItems:'center',justifyContent:'center'},
 dot:{position:'absolute',right:-1,bottom:-1,width:14,height:14,borderRadius:7,backgroundColor:C.online,borderWidth:2.5,borderColor:C.bg},
 name:{fontFamily:F.heavy,fontSize:17,color:C.ink},namePh:{width:120,height:16,borderRadius:8,backgroundColor:C.field,marginVertical:2},
 notices:{paddingHorizontal:12,paddingTop:6,gap:6},
 toEnd:{position:'absolute',right:14,bottom:84,width:40,height:40,borderRadius:20,backgroundColor:C.surface,borderWidth:1,borderColor:C.line,alignItems:'center',justifyContent:'center',elevation:4,shadowColor: C.shadow,shadowOpacity:.12,shadowRadius:8,shadowOffset:{width:0,height:3}},presence:{fontFamily:F.regular,fontSize:13,color:C.text2},
 backdrop:{position:'absolute',left:0,right:0,top:0,bottom:0,zIndex:5},
 menuAnchor:{height:0,zIndex:6},
 menu:{position:'absolute',right:10,top:4,width:240,padding:6,borderRadius:22,borderWidth:1,borderColor:C.line,backgroundColor:C.surface,shadowColor: C.shadow,shadowOpacity:.16,shadowRadius:22,shadowOffset:{width:0,height:8},elevation:10},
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
 card:{gap:10,padding:16,borderRadius:20,borderWidth:1,borderColor:C.line,backgroundColor:C.notice},
 cardTitle:{fontFamily:F.heavy,fontSize:17,color:C.ink},cardText:{fontFamily:F.regular,fontSize:14,lineHeight:20,color:C.text2},
 line:{flexDirection:'row'},
 quote:{borderLeftWidth:3,borderLeftColor:C.yellow,backgroundColor:C.shade,borderRadius:8,paddingHorizontal:8,paddingVertical:5,gap:1},
 quoteMine:{borderLeftColor:C.amberInk,backgroundColor:C.amberWash},
 quoteName:{fontFamily:F.bold,fontSize:12,color:C.amberInk},
 quoteText:{fontFamily:F.regular,fontSize:13,color:C.text2},
 replyBar:{flexDirection:'row',alignItems:'center',gap:10,marginHorizontal:12,marginBottom:6,paddingLeft:10,paddingRight:6,paddingVertical:6,borderLeftWidth:3,borderLeftColor:C.yellow,backgroundColor:C.field,borderRadius:12},
 replyX:{width:30,height:30,borderRadius:15,alignItems:'center',justifyContent:'center'},
 swipe:{maxWidth:'80%'},cap:{maxWidth:'80%'},
 bubble:{minWidth:90,paddingHorizontal:12,paddingVertical:8,gap:4},
 mine:{backgroundColor:C.bubbleMine,borderRadius:18,borderTopRightRadius:6},
 theirs:{backgroundColor:C.bubbleIn,borderRadius:18,borderTopLeftRadius:6},
 textRow:{flexDirection:'row',flexWrap:'wrap',alignItems:'flex-end',justifyContent:'flex-end',gap:10},
 text:{flexGrow:1,flexShrink:1,fontFamily:F.regular,fontSize:16,lineHeight:22,color:C.ink},
 meta:{flexDirection:'row',alignItems:'center',gap:3},time:{fontFamily:F.regular,fontSize:11,color:C.text3},
 retry:{fontFamily:F.bold,fontSize:12,color:C.danger},
 waiting:{fontFamily:F.medium,fontSize:12,color:C.amberInk,opacity:.75},
 fileRow:{flexDirection:'row',alignItems:'center',gap:10},fileIcon:{width:40,height:40,borderRadius:12,backgroundColor:C.glass,alignItems:'center',justifyContent:'center'},
 fileName:{fontFamily:F.bold,fontSize:15,color:C.ink},fileMeta:{fontFamily:F.regular,fontSize:12,color:C.text3},
 fileActions:{flexDirection:'row',flexWrap:'wrap',gap:6},
 small:{height:32,paddingHorizontal:12,borderRadius:16,backgroundColor:C.glassStrong,justifyContent:'center'},smallText:{fontFamily:F.bold,fontSize:13,color:C.ink},
 composerWrap:{borderTopWidth:1,borderColor:C.line,paddingTop:8,paddingBottom:8,gap:8,backgroundColor:C.bg},
 quick:{gap:6,paddingHorizontal:10},quickChip:{height:36,paddingHorizontal:14,borderRadius:18,borderWidth:1,borderColor:C.border,backgroundColor:C.bg,justifyContent:'center'},quickText:{fontFamily:F.semibold,fontSize:14,color:C.ink},
 composer:{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:10},
 link:{textDecorationLine:'underline'},
 albumRow:{height:52,borderRadius:16,borderWidth:1,borderColor:C.border,flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:14},
 inputBox:{flex:1,minHeight:48,borderRadius:24,borderWidth:1,borderColor:C.border,flexDirection:'row',alignItems:'center',gap:6,paddingLeft:12,paddingRight:12},
 input:{flex:1,minHeight:46,maxHeight:110,paddingVertical:12,fontFamily:F.regular,fontSize:16,color:C.ink},
 sendBtn:{width:50,height:50,borderRadius:25,backgroundColor:C.yellow,alignItems:'center',justifyContent:'center'},
 sheetBg:{flex:1,backgroundColor:C.overlay},
 sheet:{backgroundColor:C.surface,borderTopLeftRadius:28,borderTopRightRadius:28,paddingHorizontal:20,paddingTop:12,paddingBottom:34,gap:12},
 grip:{alignSelf:'center',width:40,height:5,borderRadius:3,backgroundColor:C.borderStrong},
 sheetTitle:{fontFamily:F.heavy,fontSize:20,color:C.ink},
 selBg:{position:'absolute',left:0,right:0,top:0,bottom:0,backgroundColor:'rgba(17,24,39,.35)'},
 selWrap:{position:'absolute',left:12,right:12,gap:8},
 reactBar:{backgroundColor:C.surface,borderRadius:30,paddingVertical:5,paddingHorizontal:6,shadowColor:C.shadow,shadowOpacity:.22,shadowRadius:16,shadowOffset:{width:0,height:12},elevation:12},
 reactBtn:{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center'},
 reactEmoji:{fontSize:26,lineHeight:32},
 selMenu:{width:220,padding:6,borderRadius:22,backgroundColor:C.surface,shadowColor: C.shadow,shadowOpacity:.16,shadowRadius:22,shadowOffset:{width:0,height:8},elevation:10},
 reaction:{position:'absolute',bottom:0,height:26,minWidth:32,paddingHorizontal:6,borderRadius:13,borderWidth:2,borderColor:C.bg,backgroundColor:C.field,alignItems:'center',justifyContent:'center',shadowColor:C.shadow,shadowOpacity:.15,shadowRadius:6,shadowOffset:{width:0,height:2},elevation:3},
 reactionText:{fontSize:15,lineHeight:19},
 once:{width:220,height:100,borderRadius:18,backgroundColor:'#111827',alignItems:'center',justifyContent:'center',gap:2,overflow:'hidden'},
 onceOpened:{height:72,backgroundColor:'#374151'},
 onceTitle:{fontFamily:F.regular,fontSize:14,color:'#FFFFFF'},
 onceSub:{marginTop:4,fontFamily:F.regular,fontSize:11,color:'#D1D5DB'},
 onceMeta:{position:'absolute',right:10,bottom:8,flexDirection:'row',alignItems:'center',gap:3},
 onceTime:{fontFamily:F.regular,fontSize:11,color:'#E5E7EB'},
 copyBox:{fontFamily:F.regular,fontSize:16,lineHeight:22,color:C.ink,padding:12,borderRadius:14,backgroundColor:C.field},
 code:{fontFamily:F.bold,fontSize:18,letterSpacing:1,color:C.ink,textAlign:'center',paddingVertical:8,backgroundColor:C.field,borderRadius:14,overflow:'hidden'},
}));

/** Só para a galeria de QA: mesmo balão de texto do chat, com os mesmos estilos e o mesmo gesto. */
export function DemoBubble({mine,text,time,status,swipe=true}:{mine:boolean;text:string;time:string;status?:'pending'|'sent'|'delivered';swipe?:boolean}){
  const { C } = useTheme(); const st = useSt();
 const body=<View style={[st.bubble,mine?st.mine:st.theirs]}><View style={st.textRow}><Text style={st.text}>{text}</Text><View style={st.meta}><Text style={[st.time,mine?{color:C.amberInk}:null]}>{time}</Text>{mine?<Icon name={status==='pending'?'clock':status==='delivered'?'checks':'check'} size={status==='delivered'?16:14} color={status==='pending'?C.amberInk:C.ink} stroke={2.2}/>:null}</View></View></View>;
 return <View style={[st.line,mine?{justifyContent:'flex-end'}:null,{paddingHorizontal:12,marginVertical:3}]}>{swipe?<SwipeReply style={st.swipe} onReply={()=>{}}>{body}</SwipeReply>:<View style={st.cap}>{body}</View>}</View>;
}
