import { ScrollView, Text } from 'react-native';
import { DemoBubble } from '@/components/ChatV3Screen';
import { useTheme } from '@/theme';

// Galeria de QA (só no build de teste do emulador): balões com textos curtos, longos, emoji e link.
const ROWS: [boolean, string, ('pending' | 'sent' | 'delivered')?][] = [
  [false, 'O'], [false, 'Oi'], [true, 'Oi', 'sent'], [true, 'Ei, lz?', 'pending'], [false, 'Tudo bem? 😄'],
  [true, 'Mensagem um pouco maior para ver a quebra de linha natural do balão', 'delivered'],
  [false, 'Texto bem longo: Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'],
  [true, 'https://maps.google.com/?q=-23.55,-46.63', 'delivered'], [true, 'ok', 'delivered'],
];
export default function DevBolhas() {
  const { C, dark } = useTheme();
  const label = dark ? { color: C.text3 } : null;
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ paddingVertical: 40 }} testID="qa-bolhas">
      <Text style={[{ textAlign: 'center', marginBottom: 8 }, label]}>Com gesto de responder</Text>
      {ROWS.map(([m, t, s], i) => <DemoBubble key={'a' + i} mine={m} text={t} status={s} time="22:43" />)}
      <Text style={[{ textAlign: 'center', marginVertical: 8 }, label]}>Sem gesto</Text>
      {ROWS.slice(0, 4).map(([m, t, s], i) => <DemoBubble key={'b' + i} mine={m} text={t} status={s} time="22:43" swipe={false} />)}
    </ScrollView>
  );
}
