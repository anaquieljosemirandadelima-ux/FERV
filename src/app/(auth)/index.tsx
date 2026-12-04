import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Logo } from '@/components/Logo';
import { PrimaryButton } from '@/components/ui';
import { C, F } from '@/theme';

// Boas-vindas (fundo escuro, como no protótipo).
export default function Welcome() {
  const router = useRouter();
  return (
    <SafeAreaView style={st.root} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View style={st.center}>
        <Logo height={96} />
        <Text style={st.title}>Conecte-se{'\n'}com pessoas{'\n'}reais perto de você</Text>
        <Text style={st.sub}>Converse, conheça, troque{'\n'}fotos e viva novas experiências.</Text>
      </View>
      <View style={st.bottom}>
        <PrimaryButton title="Começar" onPress={() => router.push('/entrar')} />
        <Text style={st.adult}>Só para maiores de 18 anos.</Text>
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B0B0C', paddingHorizontal: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  title: { marginTop: 10, color: '#FFFFFF', fontFamily: F.heavy, fontSize: 32, lineHeight: 37, textAlign: 'center', letterSpacing: -0.6 },
  sub: { color: C.border, fontFamily: F.regular, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  bottom: { gap: 16, paddingBottom: 24 },
  adult: { color: C.borderStrong, fontFamily: F.regular, fontSize: 13, textAlign: 'center' },
});
