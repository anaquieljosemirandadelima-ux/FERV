import { useEffect, useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import { Icon } from './Icon';
import { Enter } from './Motion';
import { PressScale, Screen } from './ui';
import { DEFAULT_FILTERS, type NearbyFilters } from '@/lib/discovery';
import { RADII } from '@/lib/social';
import { BODY_TYPES, LOOKING_FOR, STYLES } from '@/lib/profile';
import { F, makeStyles, useTheme } from '@/theme';

const AGES: [number, number, string][] = [[18, 100, 'Todas'], [18, 25, '18 – 25'], [26, 35, '26 – 35'], [36, 45, '36 – 45'], [46, 100, '46+']];
export const DEFAULT_RADIUS = 25;

// Tela "Filtros" do protótipo: cabeçalho com Redefinir, seções com chips amarelos e "Aplicar filtros".
export function FiltersModal({ open, filters, radius, onClose, onApply }: {
  open: boolean; filters: NearbyFilters; radius: number; onClose: () => void; onApply: (f: NearbyFilters, radius: number) => void;
}) {
  const st = useSt();
  const [f, setF] = useState(filters), [r, setR] = useState(radius);
  useEffect(() => { if (open) { setF(filters); setR(radius); } }, [open, filters, radius]);
  const set = (p: Partial<NearbyFilters>) => setF((x) => ({ ...x, ...p }));
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <Screen edges={['top', 'bottom']}>
        <View style={st.header}>
          <PressScale onPress={onClose} label="Voltar" style={st.icon}><Icon name="back" size={26} stroke={2.2} /></PressScale>
          <Text style={st.title} accessibilityRole="header">Filtros</Text>
          <PressScale onPress={() => { setF(DEFAULT_FILTERS); setR(DEFAULT_RADIUS); }} label="Redefinir" style={st.reset}><Text style={st.resetText}>Redefinir</Text></PressScale>
        </View>
        <ScrollView contentContainerStyle={st.body}>
          <Section title="Distância" value={'Até ' + r + ' km'} delay={0}>
            {RADII.map((km) => <Pill key={km} label={km + ' km'} on={r === km} onPress={() => setR(km)} />)}
          </Section>
          <Section title="Idade" value={AGES.find(([a, b]) => a === f.minAge && b === f.maxAge)?.[2] ?? ''} delay={30}>
            {AGES.map(([a, b, label]) => <Pill key={label} label={label} on={f.minAge === a && f.maxAge === b} onPress={() => set({ minAge: a, maxAge: b })} />)}
          </Section>
          <Section title="Porte físico" delay={60}>
            <Pill label="Todos" on={!f.body} onPress={() => set({ body: null })} />
            {BODY_TYPES.map((v) => <Pill key={v} label={v} on={f.body === v} onPress={() => set({ body: f.body === v ? null : v })} />)}
          </Section>
          <Section title="Tribo / Estilo" delay={90}>
            <Pill label="Todos" on={!f.style} onPress={() => set({ style: null })} />
            {STYLES.map((v) => <Pill key={v} label={v} on={f.style === v} onPress={() => set({ style: f.style === v ? null : v })} />)}
          </Section>
          <Section title="O que procura" delay={120}>
            <Pill label="Todos" on={!f.lookingFor} onPress={() => set({ lookingFor: null })} />
            {LOOKING_FOR.map((v) => <Pill key={v} label={v} on={f.lookingFor === v} onPress={() => set({ lookingFor: f.lookingFor === v ? null : v })} />)}
          </Section>
          <Section title="Mostrar" delay={150}>
            <Pill label="Só com foto" on={f.photoOnly} onPress={() => set({ photoOnly: !f.photoOnly })} />
            <Pill label="Mais perto" on={f.sort === 'distance'} onPress={() => set({ sort: 'distance' })} />
            <Pill label="Mais novos" on={f.sort === 'age'} onPress={() => set({ sort: 'age' })} />
          </Section>
        </ScrollView>
        <View style={st.footer}>
          <PressScale onPress={() => onApply(f, r)} label="Aplicar filtros" style={st.cta}><Text style={st.ctaText}>Aplicar filtros</Text></PressScale>
        </View>
      </Screen>
    </Modal>
  );
}

function Section({ title, value, delay, children }: { title: string; value?: string; delay: number; children: React.ReactNode }) {
  const st = useSt();
  return (
    <Enter kind="rise" delay={delay} style={{ marginTop: 22 }}>
      <View style={st.row}><Text style={st.sTitle}>{title}</Text>{value ? <Text style={st.sValue}>{value}</Text> : null}</View>
      <View style={st.wrap}>{children}</View>
    </Enter>
  );
}

export function Pill({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const { C } = useTheme();
  const st = useSt();
  return (
    <PressScale onPress={onPress} label={label} style={[st.pill, on ? st.pillOn : null]}>
      <Text style={[st.pillText, on ? { fontFamily: F.bold, color: C.onYellow } : null]}>{label}</Text>
    </PressScale>
  );
}

const useSt = makeStyles(({ C }) => ({
  header: { paddingTop: 14, paddingRight: 16, paddingLeft: 6, paddingBottom: 6, flexDirection: 'row', alignItems: 'center', gap: 4 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontFamily: F.heavy, fontSize: 22, letterSpacing: -0.4, color: C.ink },
  reset: { height: 44, justifyContent: 'center' },
  resetText: { fontFamily: F.bold, fontSize: 16, color: C.amber },
  body: { paddingHorizontal: 22, paddingBottom: 20 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  sTitle: { fontFamily: F.bold, fontSize: 17, color: C.ink },
  sValue: { fontFamily: F.regular, fontSize: 16, color: C.ink },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  pill: { height: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg, justifyContent: 'center' },
  pillOn: { backgroundColor: C.yellow, borderColor: C.yellow },
  pillText: { fontFamily: F.medium, fontSize: 16, color: C.ink },
  footer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 },
  cta: { height: 58, borderRadius: 29, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center', shadowColor: C.yellowDark, shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  ctaText: { fontFamily: F.heavy, fontSize: 18, color: C.onYellow },
}));
