import { useEffect, useRef, type ReactNode } from 'react';
import { ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { F, R, S, useTheme, makeStyles } from '@/theme';
import {useReducedMotion} from '@/lib/useReducedMotion';
import { Icon, type IconName } from './Icon';

/** Botão que encolhe de leve ao tocar (mesmo efeito do protótipo). */
const OUTER_KEYS = ['position', 'top', 'left', 'right', 'bottom', 'zIndex', 'flex', 'alignSelf', 'width', 'height', 'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical'] as const;
export function PressScale({ onPress, children, style, disabled, label, role = 'button' }: {
  onPress?: () => void; children: ReactNode; style?: StyleProp<ViewStyle>; disabled?: boolean; label?: string; role?: 'button' | 'tab' | 'link';
}) {
  const v = useRef(new Animated.Value(1)).current,reduced=useReducedMotion();
  const to = (n: number) => {if(reduced){v.stopAnimation();v.setValue(1);return;}Animated.spring(v, { toValue: n, useNativeDriver: true, speed: 40, bounciness: 6 }).start();};
  // Posição e margens ficam no Pressable (área de toque); o resto no miolo animado.
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>, outer: Record<string, unknown> = {}, inner: Record<string, unknown> = { ...flat };
  for (const k of OUTER_KEYS) if (flat[k] !== undefined) { outer[k] = flat[k]; if (k !== 'width' && k !== 'height' && k !== 'flex') delete inner[k]; else if (typeof flat[k] === 'string') inner[k] = '100%'; }
  return (
    <Pressable onPress={onPress} disabled={disabled} onPressIn={() => to(0.94)} onPressOut={() => to(1)} style={outer as ViewStyle}
      accessibilityRole={role} accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}>
      <Animated.View style={[inner as ViewStyle, { transform: [{ scale: v }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

export function PrimaryButton({ title, onPress, disabled, loading }: { title: string; onPress: () => void; disabled?: boolean; loading?: boolean }) {
  const { C } = useTheme(); const s = useS();
  const off = disabled || loading;
  return (
    <PressScale onPress={onPress} disabled={off} label={title} style={[s.primary, off ? s.primaryOff : null] as ViewStyle[]}>
      {loading ? <ActivityIndicator color={C.onYellow} /> : <Text style={[s.primaryText, off ? { color: C.muted } : null]}>{title}</Text>}
    </PressScale>
  );
}

export function GhostButton({ title, onPress, danger, disabled }: { title: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  const { C } = useTheme(); const s = useS();
  return (
    <PressScale onPress={onPress} disabled={disabled} label={title} style={s.ghost}>
      <Text style={[s.ghostText, danger ? { color: C.danger } : null]}>{title}</Text>
    </PressScale>
  );
}

export function Field({ label, hint, error, ...props }: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  const { C, T } = useTheme(); const s = useS();
  return (
    <View style={{ gap: 6 }}>
      <Text style={T.label}>{label}</Text>
      <TextInput placeholderTextColor={C.muted} {...props} accessibilityLabel={label}
        style={[s.input, props.multiline ? { height: 110, paddingTop: 14, textAlignVertical: 'top' } : null, error ? { borderColor: C.danger, borderWidth: 1.5 } : null]} />
      {error ? <Text style={[T.small, { color: C.danger }]}>{error}</Text> : hint ? <Text style={T.small}>{hint}</Text> : null}
    </View>
  );
}

export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const { C } = useTheme(); const s = useS();
  return (
    <PressScale onPress={onPress} label={label} style={[s.chip, on ? s.chipOn : null] as ViewStyle[]}>
      <Text style={[s.chipText, on ? { fontFamily: F.bold, color: C.onYellow } : null]}>{label}</Text>
    </PressScale>
  );
}

/** Cabeçalho compacto de aba: ícone + título grande + ação opcional. */
export function TabHeader({ icon, title, right }: { icon: IconName; title: string; right?: ReactNode }) {
  const { T } = useTheme(); const s = useS();
  return (
    <View style={s.tabHeader}>
      <Icon name={icon} size={28} stroke={2.2} />
      <Text style={[T.tabTitle, { flex: 1 }]} accessibilityRole="header">{title}</Text>
      {right}
    </View>
  );
}

export function BackHeader({ title, onBack, right }: { title: string; onBack: () => void; right?: ReactNode }) {
  const { T } = useTheme(); const s = useS();
  return (
    <View style={s.backHeader}>
      <PressScale onPress={onBack} label="Voltar" style={s.iconBtn}><Icon name="back" size={26} stroke={2.2} /></PressScale>
      <Text style={[T.title, { flex: 1 }]} accessibilityRole="header">{title}</Text>
      {right}
    </View>
  );
}

export function Screen({ children, edges = ['top'] as ('top' | 'bottom')[] }: { children: ReactNode; edges?: ('top' | 'bottom')[] }) {
  const { C } = useTheme();
  return <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: C.bg }}>{children}</SafeAreaView>;
}

export function Notice({ icon = 'info', children }: { icon?: IconName; children: ReactNode }) {
  const { C, T } = useTheme(); const s = useS();
  return (
    <View style={s.notice}>
      <Icon name={icon} size={20} color={C.text2} />
      <Text style={[T.bodyMuted, { flex: 1, fontSize: 14, lineHeight: 20 }]}>{children}</Text>
    </View>
  );
}

/** Tela de módulo ainda não implementado. Diz a verdade em vez de mostrar dados de mentira. */
export function NotYet({ icon, title, stage, what }: { icon: IconName; title: string; stage: number; what: string }) {
  const { C, T } = useTheme(); const s = useS();
  return (
    <Screen>
      <TabHeader icon={icon} title={title} />
      <View style={s.notYet}>
        <View style={s.notYetIcon}><Icon name={icon} size={34} color={C.text2} /></View>
        <Text style={[T.sheetTitle, { textAlign: 'center' }]}>Ainda não está pronto</Text>
        <Text style={[T.bodyMuted, { textAlign: 'center' }]}>{what}</Text>
        <Text style={[T.small, { textAlign: 'center' }]}>Entra na etapa {stage} do desenvolvimento.</Text>
      </View>
    </Screen>
  );
}

export const useS = makeStyles(({ C }) => ({
  primary: { minHeight: 54, paddingVertical: 12, borderRadius: R.pill, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center', paddingHorizontal: S.xl },
  primaryOff: { backgroundColor: C.field },
  primaryText: { fontFamily: F.heavy, fontSize: 16, color: C.onYellow, textAlign:'center' },
  ghost: { minHeight: 48, paddingVertical: 10, borderRadius: R.pill, backgroundColor: C.field, alignItems: 'center', justifyContent: 'center', paddingHorizontal: S.xl },
  ghostText: { fontFamily: F.bold, fontSize: 16, color: C.ink, textAlign:'center' },
  input: { height: 50, borderRadius: R.field, backgroundColor: C.field, paddingHorizontal: S.lg, fontFamily: F.regular, fontSize: 16, color: C.ink },
  chip: { height: 40, paddingHorizontal: S.lg, borderRadius: 20, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg, justifyContent: 'center' },
  chipOn: { backgroundColor: C.yellow, borderColor: C.yellow },
  chipText: { fontFamily: F.medium, fontSize: 15, color: C.ink },
  tabHeader: { paddingTop: 14, paddingHorizontal: S.xl, paddingRight: S.lg, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58 },
  backHeader: { paddingTop: 10, paddingLeft: 6, paddingRight: S.lg, flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 58 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  notice: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 14, borderRadius: R.field, backgroundColor: C.notice },
  notYet: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: S.x3, gap: 10, paddingBottom: 120 },
  notYetIcon: { width: 76, height: 76, borderRadius: 38, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
}));

/** Interruptor amarelo com bolinha animada (".knob" do protótipo). */
export function Toggle({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  const { C } = useTheme(); const s2 = useS2();
  const reduced = useReducedMotion();
  const x = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { x.setValue(value ? 1 : 0); return; }
    Animated.spring(x, { toValue: value ? 1 : 0, useNativeDriver: false, speed: 16, bounciness: 9 }).start();
  }, [value, reduced, x]);
  return (
    <Pressable onPress={() => !disabled && onChange(!value)} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value, disabled: !!disabled }} hitSlop={8}>
      <Animated.View style={[s2.track, { opacity: disabled ? 0.5 : 1, backgroundColor: x.interpolate({ inputRange: [0, 1], outputRange: [C.borderStrong, C.yellow] }) }]}>
        <Animated.View style={[s2.knob, { transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, 20] }) }] }]} />
      </Animated.View>
    </Pressable>
  );
}
const useS2 = makeStyles(({ C }) => ({
  track: { width: 52, height: 32, borderRadius: 16, padding: 3, justifyContent: 'center' },
  sheetBg: { flex: 1, backgroundColor: C.overlay },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20, gap: 12, maxHeight: '85%' },
  grip: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: C.borderStrong, marginBottom: 4 },
  knob: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.knob, shadowColor: C.shadow, shadowOpacity: 0.3, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
}));

/** Folha que sobe de baixo, com fundo escurecido (".sheet" do protótipo). */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const { T } = useTheme(); const s2 = useS2();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {/* Android edge-to-edge: a janela não encolhe com o teclado; o padding mantém os botões acima dele. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable style={s2.sheetBg} onPress={onClose} accessibilityLabel="Fechar" />
        <SafeAreaView edges={['bottom']} style={s2.sheet}>
          <View style={s2.grip} />
          {title ? <Text style={[T.sheetTitle, { marginBottom: 4 }]}>{title}</Text> : null}
          {children}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
