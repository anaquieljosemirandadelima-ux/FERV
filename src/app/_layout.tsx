import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { chatV3Enabled } from '@/lib/chatV3Enabled';
import { ensureIdentity } from '@/lib/chatKeys';
import { signOut } from '@/lib/googleSignIn';
import { friendlyError } from '@/lib/errors';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from '@expo-google-fonts/inter';
import {CallInviteProvider} from '@/context/CallInviteProvider';
import {NotificationProvider} from '@/context/NotificationProvider';
import { AuthProvider, useAuth } from '@/context/AuthProvider';
import { LogoTile } from '@/components/Logo';
import { GhostButton, Notice } from '@/components/ui';
import { C, T } from '@/theme';

export const unstable_settings = { anchor: 'index' };

function Gate() {
  const { status, error, reload, user } = useAuth();
  useEffect(()=>{if(!chatV3Enabled&&status==='ready'&&user?.uid)void ensureIdentity(user.uid).catch(()=>{});},[status,user?.uid]);
  const [exitError,setExitError]=useState<string|null>(null);
  const [exiting,setExiting]=useState(false);
  const path = usePathname();
  const devPreview = __DEV__ && path.startsWith('/dev');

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

  return (
    <NotificationProvider><CallInviteProvider><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: 'slide_from_right' }}>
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
      </Stack.Protected>
      <Stack.Protected guard={__DEV__}>
        <Stack.Screen name="dev/anexos" />
        <Stack.Screen name="dev/abas" />
      </Stack.Protected>
    </Stack></CallInviteProvider></NotificationProvider>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 8, backgroundColor: C.bg }}>{children}</View>;
}

export default function Root() {
  const [loaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });
  if (!loaded && !fontError) return <Center><ActivityIndicator color={C.ink} /></Center>;
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <Gate />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
