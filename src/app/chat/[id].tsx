import {chatV3Enabled} from '@/lib/chatV3Enabled';
import {ChatV3Screen} from '@/components/ChatV3Screen';
import {useEffect,useRef,useState,type ComponentRef} from 'react';
import {KeyboardAvoidingView,Platform,ScrollView,Text,View,TextInput} from 'react-native';
import {useLocalSearchParams,useRouter} from 'expo-router';
import {useAuth} from '@/context/AuthProvider';
import {BackHeader,GhostButton,Notice,PrimaryButton,Screen} from '@/components/ui';
import {Feedback} from '@/components/SocialUI';
import {ensureIdentity,readPublicKey,isVerified,verifyPeer,type Identity} from '@/lib/chatKeys';
import {safetyCode,MAX_TEXT} from '@/lib/chatCrypto';
import {getAcceptedContact,watchMessages,olderMessages,sendText,decodeMessage,mergeMessages,watchPreferences,savePreferences,type Envelope,type ChatPage,type Preferences} from '@/lib/chat';
import {watchRelationProfile} from '@/lib/social';
import {friendlyError} from '@/lib/errors';
import { F, useTheme, makeStyles } from '@/theme';
function LegacyChat({readOnly=false,onReturn}:{readOnly?:boolean;onReturn?:()=>void}){
  const { C, T } = useTheme(); const st = useSt();
 const {id:raw}=useLocalSearchParams<{id:string}>(),id=typeof raw==='string'?raw:'';
 const uid=useAuth().user?.uid??'',router=useRouter();
 const [peer,setPeer]=useState(''),[name,setName]=useState('Conversa'),[identity,setIdentity]=useState<Identity|null>(null),[peerPublic,setPeerPublic]=useState<string|null>(null),[verified,setVerified]=useState(false);
 const [rows,setRows]=useState<Envelope[]>([]),[cursor,setCursor]=useState<ChatPage['cursor']>(null),[more,setMore]=useState(false),[draft,setDraft]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[fatal,setFatal]=useState(false),[connected,setConnected]=useState(false),[rev,retry]=useState(0),[options,setOptions]=useState(false),[prefs,setPrefs]=useState<Preferences>({muted:false,archived:false}),[olderBusy,setOlderBusy]=useState(false);
 const lock=useRef(false),scroll=useRef<ComponentRef<typeof ScrollView>>(null),initial=useRef(false),generation=useRef(0);
 useEffect(()=>{
 const g=++generation.current;let active=true,stop:undefined|(()=>void);
 setRows([]);setDraft('');setPeer('');setName('Conversa');setIdentity(null);setPeerPublic(null);setVerified(false);setCursor(null);setMore(false);setError(null);setFatal(false);setConnected(false);setLoading(true);initial.current=false;
 const valid=()=>active&&g===generation.current;
 if(!id||!uid){setLoading(false);setFatal(true);return;}
 void (async()=>{const r=await getAcceptedContact(id,uid);const other=r.from===uid?r.to:r.from;
 const local=await ensureIdentity(uid);const key=await readPublicKey(other);
 if(!valid())return;setPeer(other);setIdentity(local);setPeerPublic(key);
 if(key){const ok=await isVerified(uid,other,key);if(valid())setVerified(ok);}
 if(!valid())return;
 stop=watchRelationProfile(other,p=>{if(valid()){if(!p){setFatal(true);setRows([]);setError('Perfil indisponível.');}else{setName(p.displayName);setConnected(true);}}},()=>{if(valid()){setFatal(true);setRows([]);setError('Conversa indisponível.');}},()=>{if(valid()){setConnected(false);setRows([]);initial.current=false;}});
 })().catch(e=>{if(valid()){const m=friendlyError(e);setError(readOnly&&/Restaure|chave/i.test(m)?'Não há histórico anterior neste aparelho.':m);setFatal(true);}}).finally(()=>{if(valid())setLoading(false);});
 return()=>{active=false;stop?.();};
 },[uid,id,rev]);
 useEffect(()=>{
 if(!id||!uid||!peer||!peerPublic||!identity||!verified||fatal||!connected)return;
 let active=true;const stop=watchMessages(id,p=>{if(!active)return;setRows(old=>mergeMessages(old,p.rows));if(!initial.current){initial.current=true;setCursor(p.cursor);setMore(p.more);requestAnimationFrame(()=>scroll.current?.scrollToEnd({animated:false}));}},e=>{if(active){setRows([]);setFatal(true);setError(friendlyError(e));}});return()=>{active=false;stop();};
 },[uid,id,peer,peerPublic,identity,verified,fatal,connected]);
 useEffect(()=>{if(!uid||!id||!peer||fatal)return;return watchPreferences(uid,id,setPrefs,e=>setError(friendlyError(e)));},[uid,id,peer,fatal]);
 async function confirm(){if(!peerPublic||!peer||lock.current)return;lock.current=true;setBusy(true);try{await verifyPeer(uid,peer,peerPublic);setVerified(true);}catch(e){setError(friendlyError(e));}finally{lock.current=false;setBusy(false);}}
 async function send(){if(!identity||!peerPublic||!verified||fatal||!connected||!draft.trim()||lock.current)return;lock.current=true;setBusy(true);setError(null);const value=draft,g=generation.current;try{await sendText(id,uid,peer,value,identity,peerPublic);if(g===generation.current){setDraft('');requestAnimationFrame(()=>scroll.current?.scrollToEnd({animated:true}));}}catch(e){if(g===generation.current)setError(friendlyError(e));}finally{lock.current=false;setBusy(false);}}
 async function older(){if(!cursor||olderBusy||fatal)return;setOlderBusy(true);const g=generation.current;try{const p=await olderMessages(id,cursor);if(g===generation.current){setRows(old=>mergeMessages(old,p.rows));setCursor(p.cursor);setMore(p.more);}}catch(e){setError(friendlyError(e));}finally{setOlderBusy(false);}}
 async function preference(next:Preferences){try{await savePreferences(uid,id,next);setPrefs(next);}catch(e){setError(friendlyError(e));}}
 const enabled=!!identity&&!!peerPublic&&verified&&!fatal&&connected;
 return <Screen edges={['top','bottom']}><BackHeader title={name} onBack={()=>router.canGoBack()?router.back():router.replace('/(tabs)/conversas')} right={<GhostButton title="Opções" onPress={()=>setOptions(v=>!v)}/>}/>
 <KeyboardAvoidingView style={{flex:1}} behavior="padding">
 {options?<View style={st.options}><GhostButton title={prefs.muted?'Reativar avisos':'Silenciar'} onPress={()=>void preference({...prefs,muted:!prefs.muted})}/><GhostButton title={prefs.archived?'Desarquivar':'Arquivar'} onPress={()=>void preference({...prefs,archived:!prefs.archived})}/>{identity&&peerPublic?<Text selectable style={T.small}>Código de segurança: {safetyCode(identity.publicKey,peerPublic,id)}</Text>:null}</View>:null}
 <ScrollView ref={scroll} style={{flex:1}} contentContainerStyle={st.messages} keyboardShouldPersistTaps="handled">
 <Feedback loading={loading} error={error} retry={()=>retry(v=>v+1)}/>
 {readOnly?<><Notice>Histórico anterior. Não utiliza o novo protocolo nem recebe novas mensagens por este modo.</Notice><GhostButton title="Voltar ao chat protegido" onPress={()=>onReturn?.()}/></>:null}
 {!connected&&!loading&&!fatal?<Notice>Aguardando confirmação de conexão com o servidor.</Notice>:null}
 {fatal?<GhostButton title="Segurança das conversas" onPress={()=>router.push('/seguranca-conversas')}/>:!loading&&!peerPublic?<Notice>O contato precisa abrir o aplicativo e ativar a chave de segurança. Tente novamente após isso.</Notice>:null}
 {!loading&&!fatal&&connected&&identity&&peerPublic&&!verified?<><Notice>Compare este código com o contato pessoalmente ou por um canal confiável. Só confirme se os códigos forem iguais. O servidor não recebe a chave privada.</Notice><Text selectable style={[T.sheetTitle,{textAlign:'center'}]}>{safetyCode(identity.publicKey,peerPublic,id)}</Text><PrimaryButton title="Os códigos conferem" loading={busy} onPress={()=>void confirm()}/></>:null}
 {!loading&&!fatal&&!peerPublic?<GhostButton title="Verificar novamente" onPress={()=>retry(v=>v+1)}/>:null}
 {enabled?<><Notice>Mensagens criptografadas. Guarde seu código de recuperação em Perfil, na opção Segurança das conversas.</Notice>{more?<PrimaryButton title="Carregar anteriores" loading={olderBusy} onPress={()=>void older()}/>:null}{rows.map(e=>{let text='';try{text=decodeMessage(e,id,uid,peer,identity!,peerPublic!);}catch{text='Mensagem não autenticada ou incompatível.';}const mine=e.senderId===uid;return <View key={e.id} style={[st.bubble,mine?st.mine:st.theirs]}><Text style={T.body} selectable>{text}</Text><Text style={T.small}>{e.createdAt?.toDate().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})??'Enviando…'}{mine&&!e.pending&&e.createdAt?' · Enviado':''}</Text></View>;})}</>:null}
 </ScrollView>
 {enabled&&!readOnly?<View style={st.composer}><TextInput value={draft} onChangeText={setDraft} editable={!busy} maxLength={MAX_TEXT} placeholder="Mensagem" placeholderTextColor={C.muted} multiline style={st.input}/><PrimaryButton title="Enviar" disabled={!draft.trim()} loading={busy} onPress={()=>void send()}/></View>:null}
 </KeyboardAvoidingView></Screen>;
}
export default function Chat(){
 const {id}=useLocalSearchParams<{id:string}>();const [archive,setArchive]=useState(false);
 if(chatV3Enabled&&!archive)return <ChatV3Screen id={typeof id==='string'?id:''} onArchive={()=>setArchive(true)}/>;
 return <LegacyChat readOnly={chatV3Enabled} onReturn={()=>setArchive(false)}/>;
}
const useSt=makeStyles(({ C }) => ({messages:{padding:14,gap:10,paddingBottom:20},bubble:{maxWidth:'86%',borderRadius:16,padding:12,gap:4},mine:{alignSelf:'flex-end',backgroundColor:C.yellowSoft},theirs:{alignSelf:'flex-start',backgroundColor:C.field},composer:{flexDirection:'row',alignItems:'center',gap:8,padding:10,borderTopWidth:1,borderColor:C.border},input:{flex:1,minHeight:44,maxHeight:110,borderRadius:20,backgroundColor:C.field,paddingHorizontal:12,paddingVertical:10,color:C.ink,fontFamily:F.regular,fontSize:16},options:{padding:12,gap:8}}));
