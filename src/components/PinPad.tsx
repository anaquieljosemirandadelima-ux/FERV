import { useEffect, useRef, useState } from 'react';
import { Animated, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LogoTile } from '@/components/Logo';
import { Enter } from '@/components/Motion';
import { PressScale } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { F, makeStyles } from '@/theme';

// Teclado de PIN igual ao protótipo: logo, 4 bolinhas e teclado 3x4. Treme quando erra.
export function PinPad({ title, subtitle, onDone, onCancel }: { title: string; subtitle: string; onDone: (pin: string) => Promise<boolean>; onCancel?: () => void }) {
  const st = useSt();
  const [pin, setPin] = useState(''), shake = useRef(new Animated.Value(0)).current, busy = useRef(false);
  useEffect(() => {
    if (pin.length !== 4 || busy.current) return;
    busy.current = true;
    void onDone(pin).then((ok) => {
      busy.current = false;
      if (ok) return;
      Animated.sequence([10, -10, 8, -8, 0].map((v) => Animated.timing(shake, { toValue: v, duration: 50, useNativeDriver: true }))).start();
      setPin('');
    });
  }, [pin, onDone, shake]);
  const press = (d: string) => setPin((p) => (p.length < 4 ? p + d : p));
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', onCancel ? 'x' : '', '0', 'del'];
  return (
    <SafeAreaView style={st.wrap} edges={['top', 'bottom']}>
      <Enter kind="pop" style={{ alignItems: 'center', marginTop: 40 }}><LogoTile size={72} /></Enter>
      <Enter kind="rise" delay={60} style={{ alignItems: 'center', gap: 6, marginTop: 20 }}>
        <Text style={st.title}>{title}</Text><Text style={st.sub}>{subtitle}</Text>
      </Enter>
      <Animated.View style={[st.dots, { transform: [{ translateX: shake }] }]}>
        {[0, 1, 2, 3].map((i) => <View key={i} style={[st.dot, i < pin.length ? st.dotOn : null]} />)}
      </Animated.View>
      <View style={{ flex: 1 }} />
      <View style={st.grid}>
        {keys.map((k, i) => !k ? <View key={i} style={st.key0} /> : k === 'del' ? <PressScale key={i} onPress={() => setPin((p) => p.slice(0, -1))} label="Apagar" style={st.key0}><Icon name="x" size={26} stroke={2.4} /></PressScale>
          : k === 'x' ? <PressScale key={i} onPress={onCancel} label="Cancelar" style={st.key0}><Text style={st.cancel}>Cancelar</Text></PressScale>
          : <PressScale key={i} onPress={() => press(k)} label={k} style={st.key}><Text style={st.num}>{k}</Text></PressScale>)}
      </View>
    </SafeAreaView>
  );
}

const useSt = makeStyles(({ C }) => ({
  wrap: { flex: 1, backgroundColor: C.bg, paddingHorizontal: 30, paddingBottom: 30 },
  title: { fontFamily: F.heavy, fontSize: 24, color: C.ink },
  sub: { fontFamily: F.regular, fontSize: 15, color: C.text2 },
  dots: { flexDirection: 'row', gap: 18, justifyContent: 'center', marginTop: 28 },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: C.muted },
  dotOn: { backgroundColor: C.ink, borderColor: C.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  key: { width: '30%', height: 72, borderRadius: 36, backgroundColor: C.field, alignItems: 'center', justifyContent: 'center' },
  key0: { width: '30%', height: 72, alignItems: 'center', justifyContent: 'center' },
  num: { fontFamily: F.semibold, fontSize: 28, color: C.ink },
  cancel: { fontFamily: F.bold, fontSize: 15, color: C.ink },
}));
