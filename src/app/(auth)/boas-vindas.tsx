import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Logo } from '@/components/Logo';
import { Enter } from '@/components/Motion';
import { PressScale } from '@/components/ui';
import { F, makeStyles } from '@/theme';

const BG = '#0B0B0C';

// Boas-vindas igual ao protótipo aprovado: foto no topo, degradê escuro, logo, texto e "Começar".
export default function Welcome() {
  const st = useSt();
  const router = useRouter();
  return (
    <View style={st.root}>
      <StatusBar style="light" />
      <Image source={require('../../../assets/images/boas-vindas.jpg')} style={st.photo} contentFit="cover" contentPosition="top" transition={450} accessible={false} />
      <Svg style={st.shade} width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 1 1">
        <Defs>
          <LinearGradient id="g" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={BG} stopOpacity={0} />
            <Stop offset="0.55" stopColor={BG} stopOpacity={0.85} />
            <Stop offset="0.8" stopColor={BG} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="1" height="1" fill="url(#g)" />
      </Svg>
      <SafeAreaView style={st.safe} edges={['top', 'bottom']}>
        <Enter kind="fade" style={st.center}>
          <Logo height={88} />
          <Text style={st.title}>Conecte-se{'\n'}com pessoas{'\n'}reais perto de você</Text>
          <Text style={st.sub}>Converse, conheça, troque{'\n'}fotos e viva novas experiências.</Text>
          <View style={st.dots}>{[0, 1, 2, 3].map((i) => <View key={i} style={[st.dot, i === 0 ? st.dotOn : null]} />)}</View>
        </Enter>
        <View style={st.bottom}>
          <PressScale onPress={() => router.push('/entrar')} label="Começar" style={st.cta}>
            <Text style={st.ctaText}>Começar</Text>
          </PressScale>
          <Text style={st.adult}>Só para maiores de 18 anos.</Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

const useSt = makeStyles(({ C }) => ({
  root: { flex: 1, backgroundColor: BG },
  photo: { position: 'absolute', left: 0, right: 0, top: 0, height: '66%' },
  shade: { position: 'absolute', left: 0, right: 0, top: '31%', height: '40%' },
  safe: { flex: 1, paddingHorizontal: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 14, paddingBottom: 130 },
  title: { marginTop: 6, color: '#FFFFFF', fontFamily: F.heavy, fontSize: 32, lineHeight: 37, textAlign: 'center', letterSpacing: -0.6 },
  sub: { color: '#E5E7EB', fontFamily: F.regular, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  dots: { flexDirection: 'row', gap: 8, marginTop: 4 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#6B7280' },
  dotOn: { width: 22, backgroundColor: C.yellow },
  bottom: { gap: 16, paddingBottom: 16 },
  cta: { width: '100%', height: 58, borderRadius: 29, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center', shadowColor: C.yellowDark, shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  ctaText: { fontFamily: F.heavy, fontSize: 18, color: C.onYellow },
  adult: { color: '#D1D5DB', fontFamily: F.regular, fontSize: 13, textAlign: 'center' },
}));
