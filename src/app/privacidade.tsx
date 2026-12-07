import {useState} from 'react';
import {OperationalNotices,type NoticeKind} from '@/components/OperationalNotices';
import {ScrollView,Text,View} from 'react-native';
import {useRouter} from 'expo-router';
import {useAuth} from '@/context/AuthProvider';
import {Field,GhostButton,Notice,PrimaryButton,Screen} from '@/components/ui';
import {Modal} from 'react-native';
import {useCallback,useEffect} from 'react';
import {LinkRow,Section,SettingsHeader,ToggleRow} from '@/components/SettingsUI';
import {PinPad} from '@/components/PinPad';
import {clearPin,hasPin,pinSupported,setPin} from '@/lib/pinLock';
import {presenceEnabled,setPresencePreference} from '@/lib/notificationState';
import {setVisibility} from '@/lib/social';
import {deleteAccount} from '@/lib/accountDeletion';
import {chatV3Enabled} from '@/lib/chatV3Enabled';
import {friendlyError} from '@/lib/errors';
import {T,C} from '@/theme';
export default function Privacidade(){
 const router=useRouter(),{profile,user,setProfile}=useAuth(),[confirm,setConfirm]=useState(''),[show,setShow]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [notice,setNotice]=useState<NoticeKind|null>(null),[presence,setPresence]=useState(false),[pin,setPinOn]=useState(false),[pinStep,setPinStep]=useState<null|{first?:string}>(null),[saving,setSaving]=useState(false);
 useEffect(()=>{if(!user)return;void presenceEnabled(user.uid).then(setPresence);void hasPin().then(setPinOn);},[user?.uid]);
 function run(fn:()=>Promise<void>){if(saving)return;setSaving(true);setError('');void fn().catch(e=>setError(friendlyError(e))).finally(()=>setSaving(false));}
 const pinDone=useCallback(async(code:string)=>{if(!pinStep?.first){setPinStep({first:code});return true;}if(pinStep.first!==code){setPinStep({});return false;}await setPin(code);setPinOn(true);setPinStep(null);return true;},[pinStep]);
 async function remove(){if(busy||confirm!=='EXCLUIR')return;setBusy(true);setError('');try{await deleteAccount();}catch(e){setError(friendlyError(e));}finally{setBusy(false);}}
 return <Screen edges={['top','bottom']}><SettingsHeader title="Privacidade e segurança"/><ScrollView contentContainerStyle={{paddingHorizontal:16,paddingBottom:40,gap:22}}>
 <Section title="Visibilidade" card={false}>
  <ToggleRow label="Aparecer em Pessoas por perto" hint={profile?.visible?'Quem estiver perto pode ver seu perfil.':'Perfil oculto: ninguém te encontra.'} value={!!profile?.visible} disabled={saving} onChange={v=>run(async()=>{if(!user||!profile)return;await setVisibility(user.uid,v);setProfile({...profile,visible:v});})}/>
  <ToggleRow label="Mostrar distância exata" hint="Sempre mostramos um valor aproximado, para sua segurança." value={false} disabled onChange={()=>{}}/>
  <ToggleRow label="Mostrar quando estou online" hint="Só para quem já conversa com você." value={presence} disabled={saving} onChange={v=>run(async()=>{if(!user)return;await setPresencePreference(user.uid,v);setPresence(v);})}/>
  <ToggleRow label="Bloquear capturas de tela" hint="Sempre ligado nas conversas, álbuns e fotos protegidas." value disabled onChange={()=>{}} last/>
 </Section>
 <Section title="Modo discreto" card={false} delay={60}>
  {pinSupported()?<ToggleRow label="Pedir PIN ao abrir" hint="Ninguém abre o app sem o seu PIN." value={pin} disabled={saving} onChange={v=>{if(v)setPinStep({});else run(async()=>{await clearPin();setPinOn(false);});}} last/>:<Text style={T.small}>O PIN está disponível no app Android.</Text>}
 </Section>
 <Section title="Segurança" delay={120}>
  <LinkRow icon="lock" label="Álbum privado" onPress={()=>router.push('/(tabs)/albuns')}/>
  <LinkRow icon="shield" label="Segurança das conversas" onPress={()=>router.push('/seguranca-conversas')} last/>
 </Section>
 <Text style={[T.label,{marginTop:4}]}>Seus dados</Text><GhostButton title="Avisos de privacidade" onPress={()=>setNotice('privacy')}/><GhostButton title="Condições de uso" onPress={()=>setNotice('usage')}/><Text style={T.label}>Conversas e arquivos</Text><Text style={T.bodyMuted}>O chat V3 usa chaves por aparelho e armazenamento local protegido. Cópias exportadas ou já recebidas não podem ser apagadas remotamente. Compartilhamentos temporários podem ser revogados no servidor.</Text>
 <Text style={T.label}>Chamadas e P2P</Text><Text style={T.bodyMuted}>O áudio e o vídeo usam conexão direta WebRTC. O contato pode identificar seu endereço IP. O FERV não grava chamadas. A conexão pode falhar em redes restritivas.</Text>
 <Text style={T.label}>Capturas de tela</Text><Text style={T.bodyMuted}>A proteção Android impede capturas nas telas protegidas quando suportada pelo sistema. Não impede fotografar a tela com outro aparelho. Navegadores não oferecem a mesma garantia.</Text>
 <Text style={T.label}>Bloqueio e denúncias</Text><Text style={T.bodyMuted}>Bloqueie contatos e denuncie comportamentos indevidos. A moderação recebe apenas os dados da denúncia, não suas conversas privadas.</Text>
 <Text style={T.label}>Exclusão de conta</Text><Notice>Solicitar exclusão oculta o perfil, restringe a conta e apaga o histórico criptografado neste aparelho após confirmação do servidor. Esta limpeza é irreversível. Feche outras abas do FERV antes de confirmar. O servidor processa a exclusão quando o serviço estiver habilitado. Registros restritos de segurança e cópias em outros aparelhos podem permanecer.</Notice>
 {chatV3Enabled?<><GhostButton title="Solicitar exclusão da conta" danger onPress={()=>setShow(v=>!v)}/>{show?<><Field label="Digite EXCLUIR para confirmar" value={confirm} onChangeText={setConfirm} autoCapitalize="characters" maxLength={7}/><PrimaryButton title="Confirmar solicitação de exclusão" disabled={confirm!=='EXCLUIR'} loading={busy} onPress={()=>void remove()}/><GhostButton title="Cancelar" onPress={()=>{setShow(false);setConfirm('');}}/></>:null}</>:<Notice>A solicitação de exclusão pelo aplicativo depende da liberação do servidor seguro.</Notice>}
 {error?<Text style={[T.small,{color:C.danger}]}>{error}</Text>:null}
 </ScrollView><OperationalNotices kind={notice} onClose={()=>setNotice(null)}/><Modal visible={!!pinStep} animationType="slide" onRequestClose={()=>setPinStep(null)}><PinPad key={pinStep?.first?'2':'1'} title={pinStep?.first?'Confirme o PIN':'Crie um PIN'} subtitle={pinStep?.first?'Digite os mesmos 4 números.':'Escolha 4 números para abrir o app.'} onDone={pinDone} onCancel={()=>setPinStep(null)}/></Modal></Screen>;
}
