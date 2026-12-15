import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import Svg, { Path } from 'react-native-svg';
import { useAuth } from '@/context/AuthProvider';
import { Icon } from '@/components/Icon';
import { Enter } from '@/components/Motion';
import { GhostButton, PressScale, PrimaryButton, Screen } from '@/components/ui';
import { pickImage } from '@/lib/imageData';
import { requestVerification, watchMyVerification, type VerificationState } from '@/lib/verification';
import { friendlyError } from '@/lib/errors';
import { F, useTheme, makeStyles } from '@/theme';

// Tela "Verifique seu perfil" do protótipo. A selfie vai para a fila da Moderação; quem compara é uma pessoa
// moderadora (não existe reconhecimento facial automático). O selo só é gravado pelo moderador.
const STEPS = ['Tire uma selfie fazendo um joinha 👍', 'A gente compara com as fotos do seu perfil', 'Pronto: seu perfil ganha o selo'];

export default function VerificarPerfil() {
  const { C } = useTheme(); const st = useSt();
  const router = useRouter(), { user, profile } = useAuth(), uid = user?.uid ?? '';
  const [state, setState] = useState<VerificationState | null>(null), [selfie, setSelfie] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { if (!uid) return; return watchMyVerification(uid, setState, () => setState('none')); }, [uid]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/perfil'));

  async function capture() {
    setBusy(true); setError('');
    try { const p = await pickImage('camera', { front: true }); if (p) setSelfie(p.data); } catch (e) { setError(friendlyError(e)); } finally { setBusy(false); }
  }
  async function send() {
    if (!selfie) return; setBusy(true); setError('');
    try { await requestVerification(uid, selfie); setSelfie(null); } catch (e) { setError(friendlyError(e)); } finally { setBusy(false); }
  }

  const verified = profile?.verified === true;
  const title = verified ? 'Perfil verificado' : state === 'pending' ? 'Verificação em análise' : 'Verifique seu perfil';
  const sub = verified ? 'Seu perfil mostra o selo de verificado.' : state === 'pending' ? 'Sua selfie está na fila. Quando alguém da moderação conferir, o selo aparece no seu perfil.'
    : state === 'rejected' ? 'Não foi possível confirmar pela última selfie. Tente de novo com boa luz e o rosto inteiro.' : 'Quem é verificado aparece com o selo\ne passa mais confiança.';

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={st.header}><PressScale onPress={back} label="Voltar" style={st.back}><Icon name="back" size={26} stroke={2.4} /></PressScale></View>
      <ScrollView contentContainerStyle={st.body}>
        <Enter kind="pop" style={{ alignItems: 'center' }}>
          <Svg width={76} height={76} viewBox="0 0 24 24">
            <Path d="M12 1.8l2.6 1.9 3.2-.2 1 3 2.7 1.8-1 3.1 1 3.1-2.7 1.8-1 3-3.2-.2L12 22.2l-2.6-1.9-3.2.2-1-3-2.7-1.8 1-3.1-1-3.1 2.7-1.8 1-3 3.2.2z" fill={C.yellow} />
            <Path d="M8 12.2l2.7 2.7L16.2 9.4" fill="none" stroke={C.onYellow} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </Enter>
        <Enter kind="rise" delay={40}><Text style={st.title} accessibilityRole="header">{title}</Text></Enter>
        <Enter kind="rise" delay={70}><Text style={st.sub}>{sub}</Text></Enter>
        {selfie ? <Enter kind="fade" style={{ alignItems: 'center', gap: 10 }}>
          <Image source={{ uri: selfie }} style={st.selfie} contentFit="cover" accessibilityLabel="Sua selfie" />
          <Text style={st.note}>Confira se o rosto e o joinha aparecem bem.</Text>
        </Enter> : !verified && state !== 'pending' ? <View style={{ gap: 14, marginTop: 10 }}>
          {STEPS.map((t, i) => <Enter key={t} kind="rise" delay={100 + i * 40} style={st.step}><View style={st.num}><Text style={st.numText}>{i + 1}</Text></View><Text style={st.stepText}>{t}</Text></Enter>)}
        </View> : null}
        {!verified ? <View style={st.privacy}><Icon name="shield" size={16} color={C.text2} /><Text style={st.privacyText}>A selfie serve só para a verificação e não aparece no seu perfil. Ela é apagada quando a moderação decide.</Text></View> : null}
        {profile && !profile.visible && !verified ? <Text style={st.err}>Ative “Aparecer em Pessoas por perto” para pedir a verificação.</Text> : null}
        {error ? <Text style={st.err}>{error}</Text> : null}
      </ScrollView>
      <View style={st.footer}>
        {verified || state === 'pending' ? <PrimaryButton title="Voltar ao perfil" onPress={back} />
          : selfie ? <><PrimaryButton title="Enviar para verificação" loading={busy} onPress={() => void send()} /><GhostButton title="Tirar outra" onPress={() => void capture()} disabled={busy} /></>
            : <PrimaryButton title="Começar" loading={busy || state === null} disabled={!profile?.visible} onPress={() => void capture()} />}
      </View>
    </Screen>
  );
}

const useSt = makeStyles(({ C }) => ({
  header: { height: 56, paddingHorizontal: 12, justifyContent: 'center' },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 24, paddingBottom: 24, gap: 12 },
  title: { fontFamily: F.heavy, fontSize: 26, letterSpacing: -0.5, color: C.ink, textAlign: 'center', marginTop: 8 },
  sub: { fontFamily: F.regular, fontSize: 16, lineHeight: 24, color: C.text2, textAlign: 'center' },
  step: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  num: { width: 44, height: 44, borderRadius: 14, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: F.heavy, fontSize: 18, color: C.ink },
  stepText: { flex: 1, fontFamily: F.regular, fontSize: 16, lineHeight: 22, color: C.ink },
  privacy: { flexDirection: 'row', gap: 8, marginTop: 14, paddingRight: 10 },
  privacyText: { flex: 1, fontFamily: F.regular, fontSize: 13, lineHeight: 19, color: C.text2 },
  selfie: { width: 220, height: 290, borderRadius: 24, backgroundColor: C.field, marginTop: 12 },
  note: { fontFamily: F.regular, fontSize: 14, color: C.text2 },
  err: { fontFamily: F.regular, fontSize: 13, color: C.danger, textAlign: 'center' },
  footer: { paddingHorizontal: 24, paddingBottom: 12, gap: 8 },
}));
