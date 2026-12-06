import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LogoTile } from '@/components/Logo';
import { BackHeader, Notice, PressScale, Screen } from '@/components/ui';
import { signInWithGoogle } from '@/lib/googleSignIn';
import { friendlyError } from '@/lib/errors';
import { C, F, R, T } from '@/theme';

// Entrar: só Google. Sem e-mail, telefone ou senha.
export default function Entrar() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lock=useRef(false);
  const go = async () => {
    if(lock.current)return;
    lock.current=true;
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
      // O AuthProvider decide o próximo passo (cadastro ou abas) quando o Firebase confirmar o login.
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      lock.current=false;
      setBusy(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <BackHeader title="" onBack={() => router.canGoBack() ? router.back() : router.replace('/(auth)/boas-vindas')} />
      <View style={st.body}>
        <View style={st.top}>
          <LogoTile size={96} />
          <Text style={[T.tabTitle, { fontSize: 32, marginTop: 12 }]}>Bem-vindo</Text>
          <Text style={[T.bodyMuted, { textAlign: 'center', fontSize: 16 }]}>Entre ou crie sua conta com o Google.{'\n'}Sem senha e sem formulário.</Text>
        </View>
        <PressScale onPress={go} disabled={busy} label="Continuar com Google" style={st.google}>
          {busy ? <ActivityIndicator color={C.ink} /> : <View style={st.g}><Text style={st.gText}>G</Text></View>}
          <Text style={st.googleText}>{busy ? 'Entrando…' : 'Continuar com Google'}</Text>
        </PressScale>
        {error && <Text style={[T.small, { color: C.danger, textAlign: 'center' }]} accessibilityLiveRegion="polite">{error}</Text>}
        <Notice icon="shield">Do Google pegamos só nome, e-mail e foto. A data de nascimento você informa no passo seguinte.</Notice>
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  body: { flex: 1, paddingHorizontal: 24, paddingBottom: 30, gap: 16, justifyContent: 'center' },
  top: { alignItems: 'center', gap: 6, marginBottom: 24 },
  google: { height: 56, borderRadius: R.pill, borderWidth: 1.5, borderColor: C.border, backgroundColor: C.bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  g: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  gText: { fontFamily: F.heavy, fontSize: 15, color: C.ink },
  googleText: { fontFamily: F.bold, fontSize: 16, color: C.ink },
});
