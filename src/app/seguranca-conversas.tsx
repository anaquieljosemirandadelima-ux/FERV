import {chatV3Enabled} from '@/lib/chatV3Enabled';
import {useEffect,useRef,useState} from 'react';
import {AppState,ScrollView,Text,View} from 'react-native';
import {useRouter} from 'expo-router';
import {useAuth} from '@/context/AuthProvider';
import {BackHeader,Field,GhostButton,Notice,PrimaryButton,Screen} from '@/components/ui';
import {exportRecovery,restoreRecovery} from '@/lib/chatKeys';
import {friendlyError} from '@/lib/errors';
import { useTheme } from '@/theme';
export default function SegurancaConversas(){
  const { C, T } = useTheme();
 const uid=useAuth().user?.uid??'',router=useRouter();
 const [code,setCode]=useState(''),[input,setInput]=useState(''),[confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const epoch=useRef(0),lock=useRef(false);
 useEffect(()=>{const sub=AppState.addEventListener('change',s=>{if(s!=='active'){++epoch.current;setCode('');setInput('');setConfirm(false);}});return()=>{++epoch.current;sub.remove();};},[uid]);
 async function act(kind:'export'|'restore'){
 if(lock.current||!uid)return;lock.current=true;setBusy(true);setError('');setMessage('');
 const g=epoch.current;
 try{if(kind==='export'){const result=await exportRecovery(uid);if(g===epoch.current)setCode(result);}
 else{await restoreRecovery(uid,input);if(g===epoch.current){setInput('');setMessage('Chave restaurada. Abra novamente a conversa e confira o código de segurança do contato.');}}}
 catch(e){if(g===epoch.current)setError(friendlyError(e));}finally{lock.current=false;setBusy(false);}
 }
 return <Screen edges={['top','bottom']}><BackHeader title="Segurança das conversas" onBack={()=>router.canGoBack()?router.back():router.replace('/(tabs)/perfil')}/>
 <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:20,gap:14}}>
 <Text style={T.sheetTitle}>Recuperação da chave</Text>
 {chatV3Enabled?<Notice>Este código recupera apenas as conversas antigas (versão anterior do chat). As conversas atuais ficam presas a este aparelho: se você limpar os dados do navegador, desinstalar o app ou trocar de aparelho, elas não podem ser recuperadas com este código.</Notice>:null}
 <Notice>O código é a chave privada da sua conta. Quem tiver acesso a ele poderá ler mensagens criptografadas se também obtiver os envelopes. Não envie por chat, e-mail ou print. Guarde em um gerenciador de senhas confiável ou local físico seguro. O FERV não guarda cópia.</Notice>
 {confirm?<PrimaryButton title="Exibir código privado" loading={busy} onPress={()=>void act('export')}/>:<GhostButton title="Gerar cópia de recuperação" onPress={()=>setConfirm(true)}/>}
 {code?<View style={{padding:14,gap:10,backgroundColor:C.field,borderRadius:12}}><Text style={T.label}>Código privado (não compartilhe)</Text><Text style={T.body}>{code}</Text><GhostButton title="Ocultar código" onPress={()=>{setCode('');setConfirm(false);}}/></View>:null}
 <Text style={T.sheetTitle}>Restaurar neste aparelho</Text>
 <Field label="Código de recuperação" value={input} onChangeText={setInput} autoCapitalize="none" autoCorrect={false} secureTextEntry maxLength={100}/>
 <PrimaryButton title="Restaurar chave" loading={busy} disabled={!input.trim()} onPress={()=>void act('restore')}/>
 <Notice>Use a mesma conta Google e o código guardado anteriormente. É possível acessar o histórico em outro aparelho ou navegador HTTPS usando a mesma chave. Limpar os dados do navegador pode apagar a chave local. Confirme os contatos novamente. Sem o código ou a chave original, não há recuperação.</Notice>
 {error?<Text style={[T.small,{color:C.danger}]} accessibilityLiveRegion="polite">{error}</Text>:null}{message?<Text style={T.body} accessibilityLiveRegion="polite">{message}</Text>:null}
 </ScrollView></Screen>;
}
