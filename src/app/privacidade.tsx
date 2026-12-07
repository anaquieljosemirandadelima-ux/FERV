import {useState} from 'react';
import {OperationalNotices,type NoticeKind} from '@/components/OperationalNotices';
import {ScrollView,Text,View} from 'react-native';
import {useRouter} from 'expo-router';
import {useAuth} from '@/context/AuthProvider';
import {BackHeader,Field,GhostButton,Notice,PrimaryButton,Screen} from '@/components/ui';
import {deleteAccount} from '@/lib/accountDeletion';
import {chatV3Enabled} from '@/lib/chatV3Enabled';
import {friendlyError} from '@/lib/errors';
import {T,C} from '@/theme';
export default function Privacidade(){
 const router=useRouter(),{profile}=useAuth(),[confirm,setConfirm]=useState(''),[show,setShow]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [notice,setNotice]=useState<NoticeKind|null>(null);
 async function remove(){if(busy||confirm!=='EXCLUIR')return;setBusy(true);setError('');try{await deleteAccount();}catch(e){setError(friendlyError(e));}finally{setBusy(false);}}
 return <Screen edges={['top','bottom']}><BackHeader title="Privacidade" onBack={()=>router.back()}/><ScrollView contentContainerStyle={{padding:20,gap:14}}>
 <Text style={T.title}>Seus dados e sua segurança</Text><GhostButton title="Avisos de privacidade" onPress={()=>setNotice('privacy')}/><GhostButton title="Condições de uso" onPress={()=>setNotice('usage')}/><Text style={T.label}>Visibilidade</Text><Text style={T.bodyMuted}>{profile?.visible?'Seu perfil está visível para pessoas cadastradas.':'Seu perfil está oculto.'} Você pode alterar a visibilidade e a presença no Perfil. A busca por pessoas próximas usa localização aproximada e autorização.</Text>
 <Text style={T.label}>Conversas e arquivos</Text><Text style={T.bodyMuted}>O chat V3 usa chaves por aparelho e armazenamento local protegido. Cópias exportadas ou já recebidas não podem ser apagadas remotamente. Compartilhamentos temporários podem ser revogados no servidor.</Text>
 <Text style={T.label}>Chamadas e P2P</Text><Text style={T.bodyMuted}>O áudio e o vídeo usam conexão direta WebRTC. O contato pode identificar seu endereço IP. O FERV não grava chamadas. A conexão pode falhar em redes restritivas.</Text>
 <Text style={T.label}>Capturas de tela</Text><Text style={T.bodyMuted}>A proteção Android impede capturas nas telas protegidas quando suportada pelo sistema. Não impede fotografar a tela com outro aparelho. Navegadores não oferecem a mesma garantia.</Text>
 <Text style={T.label}>Bloqueio e denúncias</Text><Text style={T.bodyMuted}>Bloqueie contatos e denuncie comportamentos indevidos. A moderação recebe apenas os dados da denúncia, não suas conversas privadas.</Text>
 <Text style={T.label}>Exclusão de conta</Text><Notice>Solicitar exclusão oculta o perfil, restringe a conta e apaga o histórico criptografado neste aparelho após confirmação do servidor. Esta limpeza é irreversível. Feche outras abas do FERV antes de confirmar. O servidor processa a exclusão quando o serviço estiver habilitado. Registros restritos de segurança e cópias em outros aparelhos podem permanecer.</Notice>
 {chatV3Enabled?<><GhostButton title="Solicitar exclusão da conta" danger onPress={()=>setShow(v=>!v)}/>{show?<><Field label="Digite EXCLUIR para confirmar" value={confirm} onChangeText={setConfirm} autoCapitalize="characters" maxLength={7}/><PrimaryButton title="Confirmar solicitação de exclusão" disabled={confirm!=='EXCLUIR'} loading={busy} onPress={()=>void remove()}/><GhostButton title="Cancelar" onPress={()=>{setShow(false);setConfirm('');}}/></>:null}</>:<Notice>A solicitação de exclusão pelo aplicativo depende da liberação do servidor seguro.</Notice>}
 {error?<Text style={[T.small,{color:C.danger}]}>{error}</Text>:null}
 </ScrollView><OperationalNotices kind={notice} onClose={()=>setNotice(null)}/></Screen>;
}
