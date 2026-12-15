import { useEffect, useRef, useState } from 'react';
import { Animated, Text, View, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import Svg, { Path } from 'react-native-svg';
import { useAuth } from '@/context/AuthProvider';
import { Enter, Ripple } from '@/components/Motion';
import { Icon } from '@/components/Icon';
import { PressScale, Screen } from '@/components/ui';
import { enablePush, pushSupported } from '@/lib/pushNative';
import { onboardingKey } from '@/lib/onboarding';
import { friendlyError } from '@/lib/errors';
import { F, useTheme, makeStyles } from '@/theme';

// Primeiro acesso (igual ao protótipo): 1) localização, 2) notificações. Depois vai direto para Perto.
export default function Permissoes() {
  const { C } = useTheme(); const st = useSt();
  const router = useRouter();
  const uid = useAuth().user?.uid ?? '';
  const push = pushSupported();
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function finish() {
    if (uid) await AsyncStorage.setItem(onboardingKey(uid), '1').catch(() => {});
    router.replace('/(tabs)/perto');
  }
  async function next() { setError(''); if (step === 1 && push) setStep(2); else await finish(); }
  async function allowLocation() {
    if (busy) return; setBusy(true); setError('');
    try { await Location.requestForegroundPermissionsAsync(); } catch (e) { setError(friendlyError(e)); } finally { setBusy(false); }
    await next();
  }
  async function allowPush() {
    if (busy || !uid) return; setBusy(true); setError('');
    try { await enablePush(uid); } catch (e) { setError(friendlyError(e)); setBusy(false); return; }
    setBusy(false); await finish();
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={st.dots}>{(push ? [1, 2] : [1]).map((i) => <Dot key={i} on={i === step} />)}</View>
      {step === 1 ? (
        <View key="loc" style={st.page}>
          <View style={st.art}>
            <Ripple size={140} color={C.yellow} />
            <Ripple size={140} color={C.yellow} delay={900} />
            <View style={st.halo} />
            <Enter kind="pop"><PinHeart /></Enter>
          </View>
          <Enter kind="up"><Text style={st.h1}>Ative sua localização</Text></Enter>
          <Enter kind="up" delay={60}><Text style={st.p}>Sem ela, a aba Perto não mostra ninguém.{'\n'}Os outros veem só a sua distância aproximada.</Text></Enter>
          {error ? <Text style={st.err}>{error}</Text> : null}
          <Enter kind="up" delay={120} style={st.actions}>
            <PressScale onPress={() => void allowLocation()} disabled={busy} label="Permitir localização" style={st.cta}><Text style={st.ctaText}>Permitir localização</Text></PressScale>
            <PressScale onPress={() => void next()} disabled={busy} label="Agora não" style={st.skip}><Text style={st.skipText}>Agora não</Text></PressScale>
          </Enter>
        </View>
      ) : (
        <View key="push" style={st.page}>
          <View style={st.art}>
            <View style={st.halo} />
            <Enter kind="pop"><Icon name="bell" size={72} stroke={1.8} /></Enter>
            <Enter kind="pop" delay={500} style={st.badge}><Text style={st.badgeText}>3</Text></Enter>
          </View>
          <Enter kind="up"><Text style={st.h1}>Ative as notificações</Text></Enter>
          <Enter kind="up" delay={60}><Text style={st.p}>Saiba na hora quando chegar mensagem,{'\n'}curtida ou pedido para ver seu álbum.</Text></Enter>
          {error ? <Text style={st.err}>{error}</Text> : null}
          <Enter kind="up" delay={120} style={st.actions}>
            <PressScale onPress={() => void allowPush()} disabled={busy} label="Permitir notificações" style={st.cta}><Text style={st.ctaText}>Permitir notificações</Text></PressScale>
            <PressScale onPress={() => void finish()} disabled={busy} label="Agora não" style={st.skip}><Text style={st.skipText}>Agora não</Text></PressScale>
          </Enter>
        </View>
      )}
    </Screen>
  );
}

function Dot({ on }: { on: boolean }) {
  const { C } = useTheme();
  const w = useRef(new Animated.Value(on ? 22 : 6)).current;
  useEffect(() => { Animated.timing(w, { toValue: on ? 22 : 6, duration: 300, useNativeDriver: false }).start(); }, [on, w]);
  return <Animated.View style={{ width: w, height: 6, borderRadius: 3, backgroundColor: on ? C.yellow : C.borderStrong }} />;
}

function PinHeart() {
  const { C } = useTheme();
  return (
    <Svg width={64} height={64} viewBox="0 0 24 24">
      <Path d="M12 22s-7.5-6.4-7.5-12.5a7.5 7.5 0 0 1 15 0C19.5 15.6 12 22 12 22z" fill={C.yellow} />
      <Path d="M12 13.4s-3-1.9-3-4a1.7 1.7 0 0 1 3-1.1 1.7 1.7 0 0 1 3 1.1c0 2.1-3 4-3 4z" fill={C.onYellow} />
    </Svg>
  );
}

const useSt = makeStyles(({ C }) => ({
  dots: { paddingTop: 20, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  page: { flex: 1, alignItems: 'center', paddingTop: 40, paddingHorizontal: 28, paddingBottom: Platform.OS === 'web' ? 34 : 20 },
  art: { width: 200, height: 200, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: C.yellowSoft },
  badge: { position: 'absolute', top: 46, right: 48, minWidth: 32, height: 32, borderRadius: 16, backgroundColor: C.yellow, borderWidth: 3, borderColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: F.heavy, fontSize: 15, color: C.onYellow },
  h1: { marginTop: 26, fontFamily: F.heavy, fontSize: 28, letterSpacing: -0.6, color: C.ink, textAlign: 'center' },
  p: { marginTop: 10, fontFamily: F.regular, fontSize: 16, lineHeight: 24, color: C.text2, textAlign: 'center' },
  err: { marginTop: 12, fontFamily: F.regular, fontSize: 13, color: C.danger, textAlign: 'center' },
  actions: { marginTop: 'auto', width: '100%', alignItems: 'stretch' },
  cta: { height: 58, borderRadius: 29, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: F.heavy, fontSize: 18, color: C.onYellow },
  skip: { marginTop: 8, height: 48, alignItems: 'center', justifyContent: 'center' },
  skipText: { fontFamily: F.bold, fontSize: 16, color: C.text2 },
}));
