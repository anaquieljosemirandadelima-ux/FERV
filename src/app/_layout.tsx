import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import {doc,onSnapshot} from 'firebase/firestore';
import {db,emulatorMode} from '@/lib/firebase';
import {useReducedMotion} from '@/lib/useReducedMotion';
import {PrivacyShield} from '@/components/PrivacyShield';
import {type Restriction} from '@/lib/moderation';
import {deleteAccount,finishDeletionOnDevice} from '@/lib/accountDeletion';
import {resumeLocalDeletions} from '@/lib/localDeletion';
import {clearTemporaryMediaAtStartup} from '@/lib/tempMedia';
import { chatV3Enabled } from '@/lib/chatV3Enabled';
import { ensureIdentity } from '@/lib/chatKeys';
import { signOut } from '@/lib/googleSignIn';
import { friendlyError } from '@/lib/errors';
import { ActivityIndicator, LogBox, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from '@expo-google-fonts/inter';
import {OfflineGate,PinGate} from '@/components/AppGates';
import {CallInviteProvider} from '@/context/CallInviteProvider';
import {NotificationProvider} from '@/context/NotificationProvider';
import { AuthProvider, useAuth } from '@/context/AuthProvider';
import { LogoTile } from '@/components/Logo';
import { Field, GhostButton, Notice, PrimaryButton } from '@/components/ui';
import { ThemeProvider, useTheme } from '@/theme';
// Conferência visual local: sem avisos de desenvolvimento por cima das telas.
if (emulatorMode) { LogBox.ignoreAllLogs(true); (globalThis as { __fervQAgo?: unknown }).__fervQAgo = (path: string) => router.push(path as never); }

export const unstable_settings = { anchor: 'index' };

function Gate() {
  const { C, T } = useTheme();
  const { status, error, reload, user } = useAuth();
  const [exitError,setExitError]=useState<string|null>(null);
  const [localReady,setLocalReady]=useState(false),[localError,setLocalError]=useState(false),[localRetry,setLocalRetry]=useState(0);
  useEffect(()=>{if(localReady&&!chatV3Enabled&&status==='ready'&&user?.uid)void ensureIdentity(user.uid).catch(()=>{});},[localReady,status,user?.uid]);
  useEffect(()=>{let live=true;setLocalReady(false);setLocalError(false);void clearTemporaryMediaAtStartup().then(()=>resumeLocalDeletions()).then(()=>{if(live)setLocalReady(true);}).catch(()=>{if(live)setLocalError(true);});return()=>{live=false;};},[localRetry]);
  const [exiting,setExiting]=useState(false),[deleteConfirm,setDeleteConfirm]=useState(''),[showDelete,setShowDelete]=useState(false);
  const [confirmedRequest,setConfirmedRequest]=useState<{uid:string;confirmed:boolean}|null>(null);
  const path = usePathname(),reduced=useReducedMotion();
  const [restrictionState,setRestrictionState]=useState<{uid:string;retry:number;restriction:Restriction|null;error:boolean}|null>(null),[restrictionRetry,setRestrictionRetry]=useState(0);
  const uid=user?.uid;
  // A previous user's successful check must never authorize the next user.
  const currentRestriction=restrictionState?.uid===uid&&restrictionState?.retry===restrictionRetry?restrictionState:null;
  const restriction=currentRestriction?.restriction??null,restrictionChecked=!!currentRestriction&&!currentRestriction.error,restrictionError=!!currentRestriction?.error;
  useEffect(()=>{
   setRestrictionState(null);setExitError(null);setDeleteConfirm('');setShowDelete(false);
   if(!chatV3Enabled||status!=='ready'||!uid)return;
   let live=true;
   const stop=onSnapshot(doc(db(),'accountRestrictions',uid),{includeMetadataChanges:true},s=>{
    if(live&&!s.metadata.fromCache)setRestrictionState({uid,retry:restrictionRetry,restriction:s.exists()?s.data() as Restriction:null,error:false});
   },()=>{if(live)setRestrictionState({uid,retry:restrictionRetry,restriction:null,error:true});});
   return()=>{live=false;stop();};
  },[status,uid,restrictionRetry]);
  useEffect(()=>{setConfirmedRequest(null);if(!chatV3Enabled||!uid||status!=='ready'||!restriction)return;let live=true;const stop=onSnapshot(doc(db(),'privacyRequests',uid),{includeMetadataChanges:true},s=>{if(live&&!s.metadata.fromCache){const v=s.data();setConfirmedRequest({uid,confirmed:v?.uid===uid&&v?.confirmed===true&&['pending','processing','completed'].includes(v.state)});}},()=>{if(live)setConfirmedRequest(null);});return()=>{live=false;stop();};},[uid,status,restriction?.kind]);
  const deletionConfirmed=confirmedRequest?.uid===uid&&confirmedRequest?.confirmed===true;
  const sensitive=path.startsWith('/chat/')||path.startsWith('/album/')||path==='/seguranca-conversas'||path==='/privacidade'||path==='/moderacao';
  // Galerias /dev: só em desenvolvimento ou na cópia x86_64 de teste do emulador (nunca no APK distribuído).
  const devPreview = (__DEV__ || process.env.EXPO_PUBLIC_FERV_QA === '1') && path.startsWith('/dev');

  if(!localReady){return <Center><LogoTile size={80}/>{localError?<><Notice>Não foi possível concluir a limpeza local confirmada. Feche outras abas ou telas do FERV e tente novamente. Nenhum histórico de outras contas será apagado.</Notice><GhostButton title="Repetir limpeza" onPress={()=>setLocalRetry(v=>v+1)}/></>:<ActivityIndicator color={C.ink}/>}</Center>;}
  if (status === 'unconfigured' && !devPreview) {
    return (
      <Center>
        <LogoTile size={80} />
        <Text style={[T.sheetTitle, { marginTop: 18, textAlign: 'center' }]}>Firebase não configurado</Text>
        <Notice>Copie o arquivo .env.example para .env, preencha as chaves do seu projeto Firebase e reinicie o app. Sem isso o login não funciona.</Notice>
      </Center>
    );
  }
  if (status === 'loading') {
    return <Center><LogoTile size={80} /><ActivityIndicator color={C.ink} style={{ marginTop: 24 }} /></Center>;
  }
  if (status === 'error') {
    return (
      <Center>
        <Text style={[T.sheetTitle, { textAlign: 'center' }]}>Não foi possível carregar sua conta</Text>
        <Text style={[T.bodyMuted, { textAlign: 'center', marginVertical: 12 }]}>{error}</Text>
        <GhostButton title="Tentar de novo" onPress={() => {setExitError(null);void reload();}} />
        {!exiting?<GhostButton title="Sair e usar outra conta" onPress={()=>{setExiting(true);setExitError(null);void signOut().then(()=>reload()).catch(e=>setExitError(friendlyError(e))).finally(()=>setExiting(false));}}/>:<ActivityIndicator color={C.ink}/>}
        {exitError?<Text style={[T.small,{color:C.danger}]}>{exitError}</Text>:null}
      </Center>
    );
  }

  if(chatV3Enabled&&status==='ready'&&!devPreview&&(!restrictionChecked||restriction)){return <Center><LogoTile size={80}/><Text style={T.title}>{restriction?restriction.kind==='deletion_requested'?'Exclusão solicitada':'Conta restrita':restrictionError?'Não foi possível verificar sua conta':'Verificando conta'}</Text><Notice>{restriction?restriction.kind==='deletion_requested'?'Sua solicitação está registrada. O perfil está oculto e o acesso está restrito até o processamento.':'Seu acesso está suspenso. A decisão pode ser revista por um moderador autorizado.':'É necessária uma verificação segura da conta antes de continuar.'}</Notice>{restrictionError?<GhostButton title="Tentar novamente" onPress={()=>setRestrictionRetry(v=>v+1)}/>:null}{restriction?.kind==='suspended'&&!deletionConfirmed?<><GhostButton title="Solicitar exclusão" danger onPress={()=>setShowDelete(v=>!v)}/>{showDelete?<><Notice>Digite EXCLUIR. A conta permanecerá restrita enquanto o servidor processa a solicitação. Se a autenticação estiver expirada, saia e entre novamente.</Notice><Field label="Confirme com EXCLUIR" value={deleteConfirm} onChangeText={setDeleteConfirm} maxLength={7} autoCapitalize="characters"/><PrimaryButton title="Confirmar exclusão" loading={exiting} disabled={deleteConfirm!=='EXCLUIR'} onPress={()=>{setExiting(true);void deleteAccount().catch(e=>setExitError(friendlyError(e))).finally(()=>setExiting(false));}}/></>:null}</>:null}{(restriction?.kind==='deletion_requested'||deletionConfirmed)&&user?.uid?<PrimaryButton title="Finalizar limpeza neste aparelho e sair" loading={exiting} onPress={()=>{if(exiting)return;setExiting(true);setExitError(null);void finishDeletionOnDevice(user.uid).catch(e=>setExitError(friendlyError(e))).finally(()=>setExiting(false));}}/>:<GhostButton title="Sair" onPress={()=>void signOut().catch(e=>setExitError(friendlyError(e)))}/>}{exitError?<Text style={T.small}>{exitError}</Text>:null}</Center>;}
  return (
    <NotificationProvider><CallInviteProvider><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: reduced?'none':'slide_from_right' }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="+not-found" />
      <Stack.Protected guard={status === 'signedOut'}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'needsSignup'}>
        <Stack.Screen name="cadastro" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'ready'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="editar-perfil" />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="album/[id]" />
        <Stack.Screen name="seguranca-conversas" />
        <Stack.Screen name="moderacao" />
        <Stack.Screen name="privacidade" />
        <Stack.Screen name="permissoes" options={{ animation: reduced ? 'none' : 'fade', gestureEnabled: false }} />
        <Stack.Screen name="pessoa/[uid]" />
        <Stack.Screen name="solicitacoes" />
        <Stack.Screen name="configuracoes" />
        <Stack.Screen name="verificar-perfil" />
        <Stack.Screen name="quem-viu" />
        <Stack.Screen name="status/[uid]" options={{ animation: reduced ? 'none' : 'fade' }} />
      </Stack.Protected>
      <Stack.Protected guard={__DEV__ || process.env.EXPO_PUBLIC_FERV_QA === '1'}>
        <Stack.Screen name="dev/anexos" />
        <Stack.Screen name="dev/abas" />
        <Stack.Screen name="dev/bolhas" />
      </Stack.Protected>
    </Stack><PrivacyShield enabled={status==='ready'&&sensitive}/><PinGate enabled={status==='ready'}/><OfflineGate enabled={status==='ready'}/></CallInviteProvider></NotificationProvider>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  const { C } = useTheme();
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 8, backgroundColor: C.bg }}>{children}</View>;
}

export default function Root() {
  return <ThemeProvider><Themed /></ThemeProvider>;
}

function Themed() {
  const { C, dark } = useTheme();
  const [loaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });
  // Fundo da navegação (atrás das telas nas transições) acompanha o tema.
  const nav = useMemo(() => {
    if (!dark) return DefaultTheme;
    return { ...DarkTheme, colors: { ...DarkTheme.colors, background: C.bg, card: C.bg, text: C.ink, border: C.border } };
  }, [dark, C]);
  if (!loaded && !fontError) return <Center><ActivityIndicator color={C.ink} /></Center>;
  return (
    <SafeAreaProvider>
      <NavigationThemeProvider value={nav}>
        <AuthProvider>
          <StatusBar style={dark ? 'light' : 'dark'} />
          <Gate />
        </AuthProvider>
      </NavigationThemeProvider>
    </SafeAreaProvider>
  );
}
