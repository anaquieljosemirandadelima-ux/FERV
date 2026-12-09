import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useReducedMotion } from '@/lib/useReducedMotion';
import { C, F } from '@/theme';
import { Icon, type IconName } from './Icon';

// Ordem da referência aprovada: Perto, Fervo, Conversas, Álbuns, Curtidas, Perfil.
// "Fervo" (chama) abre a tela de atividades/notificações (mesma rota de antes).
export const TABS: { route: string; label: string; icon: IconName }[] = [
  { route: 'perto', label: 'Pessoas por perto', icon: 'pin' },
  { route: 'notificacoes', label: 'Fervo', icon: 'flame' },
  { route: 'conversas', label: 'Conversas', icon: 'chat' },
  { route: 'albuns', label: 'Álbuns', icon: 'albums' },
  { route: 'curtidas', label: 'Curtidas', icon: 'heart' },
  { route: 'perfil', label: 'Perfil', icon: 'user' },
];

export const BAR_COLOR = '#4A0016';
const BAR_H = 64; // altura da barra sem a área segura
const DURATION = 300;
const RADIUS = 18;
export const TAB_BAR_SPACE = BAR_H;
/** Espaço que as listas das abas precisam deixar no fim para nada ficar atrás da barra. */
export function useTabBarSpace() { const insets = useSafeAreaInsets(); return BAR_H + insets.bottom; }

type Props = {
  activeRoute: string;
  onSelect: (route: string) => void;
  badges?: Partial<Record<string, number>>;
};

/** Forma da barra com a cavidade em U centrada em x=w (largura total 2w). Desliza só por translateX (driver nativo). */
export function barPath(w: number, slot: number, total: number) {
  const c = w, a = slot * 1.02, d = BAR_H - 6;
  return `M0 0H${c - a}C${c - 0.68 * a} 0 ${c - 0.6 * a} ${0.42 * d} ${c - 0.5 * a} ${0.68 * d}C${c - 0.4 * a} ${0.94 * d} ${c - 0.25 * a} ${d} ${c} ${d}C${c + 0.25 * a} ${d} ${c + 0.4 * a} ${0.94 * d} ${c + 0.5 * a} ${0.68 * d}C${c + 0.6 * a} ${0.42 * d} ${c + 0.68 * a} 0 ${c + a} 0H${2 * w}V${total}H0Z`;
}

export function TabBar({ activeRoute, onSelect, badges = {} }: Props) {
  const insets = useSafeAreaInsets(), reduced = useReducedMotion();
  const [w, setW] = useState(0);
  const index = Math.max(0, TABS.findIndex((t) => t.route === activeRoute));
  const slot = w / TABS.length, total = BAR_H + insets.bottom;
  const x = useRef(new Animated.Value(0)).current;
  const lift = useRef(TABS.map((_, i) => new Animated.Value(i === index ? 1 : 0))).current;
  const placed = useRef(false);
  const path = useMemo(() => (w ? barPath(w, slot, total) : ''), [w, slot, total]);

  useEffect(() => {
    if (!slot) return;
    const to = (index + 0.5) * slot - w;
    if (reduced || !placed.current) { placed.current = true; x.setValue(to); lift.forEach((v, i) => v.setValue(i === index ? 1 : 0)); return; }
    const ease = Easing.bezier(0.4, 0, 0.2, 1);
    Animated.parallel([
      Animated.timing(x, { toValue: to, duration: DURATION, easing: ease, useNativeDriver: true }),
      ...lift.map((v, i) => Animated.timing(v, { toValue: i === index ? 1 : 0, duration: DURATION, easing: ease, useNativeDriver: true })),
    ]).start();
  }, [index, slot, w, x, lift, reduced]);

  return (
    <View style={[st.wrap, { height: total }]} accessibilityRole="tablist" onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (
        <Animated.View pointerEvents="none" style={[st.shape, { width: 2 * w, height: total, transform: [{ translateX: x }] }]}>
          <Svg width={2 * w} height={total}><Path d={path} fill={BAR_COLOR} /></Svg>
        </Animated.View>
      )}
      {w > 0 && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width={w} height={RADIUS} style={st.corners}>
            <Path d={`M0 0H${RADIUS}A${RADIUS} ${RADIUS} 0 0 0 0 ${RADIUS}Z`} fill={C.bg} />
            <Path d={`M${w} 0H${w - RADIUS}A${RADIUS} ${RADIUS} 0 0 1 ${w} ${RADIUS}Z`} fill={C.bg} />
          </Svg>
        </View>
      )}
      <View style={st.row}>
        {TABS.map((t, i) => {
          const on = i === index, n = badges[t.route] ?? 0, v = lift[i];
          const move = { transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -2] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) }] };
          return (
            <Pressable key={t.route} style={st.item} onPress={() => onSelect(t.route)} accessibilityRole="tab"
              accessibilityLabel={n > 0 ? `${t.label}: ${n} novas` : t.label} accessibilityState={{ selected: on }} testID={`tab-${t.route}`}>
              <Animated.View style={move}>
                <Animated.View style={{ opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}><Icon name={t.icon} size={26} color="#FFFFFF" stroke={2} /></Animated.View>
                <Animated.View style={[StyleSheet.absoluteFill, { opacity: v }]}><Icon name={t.icon} size={26} color={BAR_COLOR} stroke={2.5} /></Animated.View>
              </Animated.View>
              {n > 0 && <View style={st.badge}><Text style={st.badgeText}>{n > 99 ? '99+' : n}</Text></View>}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.bg, overflow: 'hidden' },
  shape: { position: 'absolute', left: 0, top: 0 },
  corners: { position: 'absolute', left: 0, top: 0 },
  row: { flexDirection: 'row', height: BAR_H },
  item: { flex: 1, height: BAR_H, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute', top: 8, right: '50%', marginRight: -24, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.yellow,
    borderWidth: 2, borderColor: BAR_COLOR, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
  },
  badgeText: { fontFamily: F.heavy, fontSize: 11, color: C.ink },
});
