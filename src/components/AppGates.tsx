import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, StyleSheet, Text, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { PinPad } from '@/components/PinPad';
import { Enter } from '@/components/Motion';
import { PressScale, PrimaryButton } from '@/components/ui';
import { checkPin, hasPin } from '@/lib/pinLock';
import { C, F } from '@/theme';

// Bloqueio por PIN: pede ao abrir e ao voltar depois de 30 s em segundo plano.
export function PinGate({ enabled }: { enabled: boolean }) {
  const [locked, setLocked] = useState(false), left = useRef<number | null>(null);
  useEffect(() => {
    if (!enabled) { setLocked(false); return; }
    void hasPin().then((on) => setLocked(on));
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') left.current = Date.now();
      if (s === 'active' && left.current && Date.now() - left.current > 30000) void hasPin().then((on) => { if (on) setLocked(true); });
      if (s === 'active') left.current = null;
    });
    return () => sub.remove();
  }, [enabled]);
  const done = useCallback(async (pin: string) => { const ok = await checkPin(pin); if (ok) setLocked(false); return ok; }, []);
  return <Modal visible={locked} animationType="fade" onRequestClose={() => {}} statusBarTranslucent><PinPad title="Digite seu PIN" subtitle="O app está protegido." onDone={done} /></Modal>;
}

// Tela "Sem conexão" do protótipo, mostrada quando o aparelho fica sem internet.
export function OfflineGate({ enabled }: { enabled: boolean }) {
  const [offline, setOffline] = useState(false), [dismissed, setDismissed] = useState(false), [checking, setChecking] = useState(false), router = useRouter();
  useEffect(() => NetInfo.addEventListener((s) => { const off = s.isConnected === false || s.isInternetReachable === false; setOffline(off); if (!off) setDismissed(false); }), []);
  const retry = async () => { setChecking(true); try { const s = await NetInfo.refresh(); setOffline(s.isConnected === false || s.isInternetReachable === false); } finally { setChecking(false); } };
  return (
    <Modal visible={enabled && offline && !dismissed} animationType="fade" onRequestClose={() => setDismissed(true)} statusBarTranslucent>
      <View style={st.wrap}>
        <Enter kind="pop" style={st.circle}>
          <Svg width={96} height={96} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={1.8} strokeLinecap="round" strokeDasharray="2.4 1.6">
            <Path d="M2 8.8a15 15 0 0 1 20 0" /><Path d="M5 12.6a10 10 0 0 1 14 0" /><Path d="M8.5 16.2a5 5 0 0 1 7 0" />
            <Circle cx={12} cy={19.6} r={1.2} fill={C.ink} strokeDasharray="0" /><Line x1={4} y1={4} x2={20} y2={20} stroke="#DC2626" strokeWidth={2} strokeDasharray="0" />
          </Svg>
        </Enter>
        <Enter kind="rise" delay={80} style={{ alignItems: 'center', gap: 8 }}>
          <Text style={st.title}>Sem conexão</Text>
          <Text style={st.sub}>Confira o Wi-Fi ou os dados móveis. Suas mensagens são enviadas quando a internet voltar.</Text>
        </Enter>
        <Enter kind="rise" delay={140} style={{ alignSelf: 'stretch', gap: 14, marginTop: 14 }}>
          <PrimaryButton title="Tentar de novo" loading={checking} onPress={() => void retry()} />
          <PressScale onPress={() => { setDismissed(true); router.navigate('/(tabs)/conversas'); }} label="Ver conversas salvas" style={{ alignItems: 'center', padding: 8 }}><Text style={st.link}>Ver conversas salvas</Text></PressScale>
        </Enter>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 30, gap: 18 },
  circle: { width: 170, height: 170, borderRadius: 85, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  title: { fontFamily: F.heavy, fontSize: 26, color: C.ink },
  sub: { fontFamily: F.regular, fontSize: 16, lineHeight: 24, color: C.text2, textAlign: 'center' },
  link: { fontFamily: F.bold, fontSize: 15, color: C.ink },
});
