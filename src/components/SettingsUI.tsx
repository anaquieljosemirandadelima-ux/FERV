import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Icon, type IconName } from '@/components/Icon';
import { Enter } from '@/components/Motion';
import { PressScale, Toggle } from '@/components/ui';
import { F, useTheme, makeStyles } from '@/theme';

// Peças das telas de ajustes do protótipo: cabeçalho com seta, seção em caixa alta e linhas com chave ou seta.
export function SettingsHeader({ title, right }: { title: string; right?: ReactNode }) {
  const st = useSt();
  const router = useRouter();
  return <View style={st.header}><PressScale onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/perfil'))} label="Voltar" style={st.back}><Icon name="back" size={26} stroke={2.4} /></PressScale><Text style={st.title} numberOfLines={1} accessibilityRole="header">{title}</Text>{right}</View>;
}
export function Section({ title, children, card = true, delay = 0 }: { title: string; children: ReactNode; card?: boolean; delay?: number }) {
  const st = useSt();
  return <Enter kind="up" delay={delay} style={{ gap: 10 }}><Text style={st.section}>{title}</Text><View style={card ? st.card : null}>{children}</View></Enter>;
}
export function ToggleRow({ label, hint, value, onChange, disabled, last }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; last?: boolean }) {
  const st = useSt();
  return <View style={[st.row, last ? null : st.line]}><View style={{ flex: 1, gap: 3 }}><Text style={st.label}>{label}</Text>{hint ? <Text style={st.hint}>{hint}</Text> : null}</View><Toggle value={value} onChange={onChange} label={label} disabled={disabled} /></View>;
}
export function LinkRow({ icon, label, value, onPress, last, danger }: { icon?: IconName; label: string; value?: string; onPress: () => void; last?: boolean; danger?: boolean }) {
  const { C } = useTheme(); const st = useSt();
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [st.row, last ? null : st.line, pressed ? { backgroundColor: C.yellowPale } : null]}>
    {icon ? <View style={[st.tile, danger ? { backgroundColor: C.dangerSoft } : null]}><Icon name={icon} size={20} color={danger ? C.danger : C.ink} /></View> : null}
    <Text style={[st.label, { flex: 1 }, danger ? { color: C.danger } : null]}>{label}</Text>
    {value ? <Text style={st.value}>{value}</Text> : null}
    {danger ? null : <Icon name="chev" size={20} color={C.muted} stroke={2.4} />}
  </Pressable>;
}
const useSt = makeStyles(({ C }) => ({
  header: { height: 64, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontFamily: F.heavy, fontSize: 22, letterSpacing: -0.4, color: C.ink },
  section: { fontFamily: F.heavy, fontSize: 13, letterSpacing: 0.5, color: C.text2, textTransform: 'uppercase' },
  card: { borderRadius: 20, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, paddingHorizontal: 14, shadowColor: C.shadow, shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  row: { minHeight: 58, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  line: { borderBottomWidth: 1, borderBottomColor: C.line },
  tile: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: F.bold, fontSize: 16, color: C.ink },
  hint: { fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: C.text3 },
  value: { fontFamily: F.regular, fontSize: 14, color: C.text3 },
}));
