import { useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LogoTile } from '@/components/Logo';
import { GoogleLogo } from '@/components/GoogleLogo';
import { Enter } from '@/components/Motion';
import { Icon } from '@/components/Icon';
import { OperationalNotices, type NoticeKind } from '@/components/OperationalNotices';
import { BackHeader, PressScale, Screen } from '@/components/ui';
import { signInWithGoogle } from '@/lib/googleSignIn';
import { friendlyError } from '@/lib/errors';
import { F, useTheme, makeStyles } from '@/theme';

// Entrar: só Google. Sem e-mail, telefone ou senha (igual ao protótipo aprovado).
export default function Entrar() {
  const { C, T } = useTheme(); const st = useSt();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeKind | null>(null);

  const lock = useRef(false);
  const go = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
      // O AuthProvider decide o próximo passo (cadastro ou abas) quando o Firebase confirmar o login.
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <BackHeader title="" onBack={() => router.canGoBack() ? router.back() : router.replace('/(auth)/boas-vindas')} />
      <View style={st.body}>
        <Enter kind="fade" style={st.top}>
          <Enter kind="pop"><View style={st.tileShadow}><LogoTile size={96} /></View></Enter>
          <Text style={[T.tabTitle, { fontSize: 32, marginTop: 12 }]}>Bem-vindo</Text>
          <Text style={[T.bodyMuted, { textAlign: 'center', fontSize: 16, lineHeight: 24 }]}>Entre ou crie sua conta com o Google.{'\n'}Sem senha e sem formulário.</Text>
        </Enter>
        <Enter kind="up" delay={80} style={{ marginTop: 40, gap: 14 }}>
          <PressScale onPress={go} disabled={busy} label="Continuar com Google" style={st.google}>
            {busy ? <ActivityIndicator color={C.ink} /> : <GoogleLogo size={24} />}
            <Text style={st.googleText}>{busy ? 'Conectando…' : 'Continuar com Google'}</Text>
          </PressScale>
          <View style={st.info}>
            <Icon name="shield" size={20} color={C.text2} />
            <Text style={st.infoText}>Do Google pegamos só <Text style={st.b}>nome, e-mail e foto</Text>. A data de nascimento você informa no passo seguinte e só a idade aparece no perfil.</Text>
          </View>
          {error && <Text style={[T.small, { color: C.danger, textAlign: 'center' }]} accessibilityLiveRegion="polite">{error}</Text>}
        </Enter>
        <Text style={st.terms}>
          Ao continuar, você aceita os <Text style={st.b} onPress={() => setNotice('usage')} accessibilityRole="link">Termos de Uso</Text> e a{'\n'}
          <Text style={st.b} onPress={() => setNotice('privacy')} accessibilityRole="link">Política de Privacidade</Text> e confirma ter 18 anos ou mais.
        </Text>
      </View>
      <OperationalNotices kind={notice} onClose={() => setNotice(null)} />
    </Screen>
  );
}

const useSt = makeStyles(({ C }) => ({
  body: { flex: 1, paddingHorizontal: 24, paddingBottom: 20, paddingTop: 10 },
  top: { alignItems: 'center', gap: 6 },
  tileShadow: { borderRadius: 27, shadowColor: C.shadow, shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  google: { height: 58, borderRadius: 29, borderWidth: 1.5, borderColor: C.border, backgroundColor: C.bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, shadowColor: C.shadow, shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  googleText: { fontFamily: F.heavy, fontSize: 17, color: C.ink },
  info: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, backgroundColor: C.notice },
  infoText: { flex: 1, fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.text2 },
  b: { fontFamily: F.heavy, color: C.ink },
  terms: { marginTop: 'auto', textAlign: 'center', fontFamily: F.regular, fontSize: 13, lineHeight: 19, color: C.text2 },
}));
