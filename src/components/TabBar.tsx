import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import {useReducedMotion} from '@/lib/useReducedMotion';
import { C, F } from '@/theme';
import { Icon, type IconName } from './Icon';

// Ordem definida pelo dono do projeto.
export const TABS: { route: string; label: string; icon: IconName }[] = [
  { route: 'perto', label: 'Pessoas por perto', icon: 'pin' },
  { route: 'conversas', label: 'Conversas', icon: 'chat' },
  { route: 'albuns', label: 'Álbuns', icon: 'albums' },
  { route: 'curtidas', label: 'Curtidas', icon: 'heart' },
  { route: 'notificacoes', label: 'Notificações', icon: 'bell' },
  { route: 'perfil', label: 'Perfil', icon: 'user' },
];

const PILL_W = 50;
export const TAB_BAR_SPACE = 68 + 22; // altura da barra + distância da borda (sem a área segura)
// Distância da barra até a borda: 22 como no protótipo, mas sem somar a área do sistema por inteiro
// (com navegação por 3 botões a barra ficava alta demais, com conteúdo aparecendo embaixo dela).
export const barBottom = (inset: number) => Math.max(22, inset + 8);
/** Espaço que as listas das abas precisam deixar no fim para nada ficar atrás da barra. */
export function useTabBarSpace() { const insets = useSafeAreaInsets(); return 68 + barBottom(insets.bottom); }

type Props = {
  activeRoute: string;
  onSelect: (route: string) => void;
  badges?: Partial<Record<string, number>>;
};

export function TabBar({ activeRoute, onSelect, badges = {} }: Props) {
  const insets = useSafeAreaInsets(),reduced=useReducedMotion();
  const [w, setW] = useState(0);
  const index = Math.max(0, TABS.findIndex((t) => t.route === activeRoute));
  const x = useRef(new Animated.Value(0)).current;
  const slot = w / TABS.length,pillWidth=Math.min(PILL_W,Math.max(0,slot-4));

  useEffect(() => {
    if (!slot) return;
    const next=index*slot+(slot-pillWidth)/2;if(reduced){x.stopAnimation();x.setValue(next);return;}
    Animated.spring(x, { toValue: next, useNativeDriver: false, speed: 18, bounciness: 7 }).start();
  }, [index, slot, x,pillWidth,reduced]);

  return (
    <View style={[st.wrap, { bottom: barBottom(insets.bottom) }]} accessibilityRole="tablist" onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {slot > 0 && <Animated.View pointerEvents="none" style={[st.pill, { width:pillWidth,transform: [{ translateX: x }] }]} />}
      {TABS.map((t) => {
        const on = t.route === activeRoute;
        const n = badges[t.route] ?? 0;
        return (
          <Pressable key={t.route} style={st.item} onPress={() => onSelect(t.route)} accessibilityRole="tab"
            accessibilityLabel={n > 0 ? `${t.label}: ${n} novas` : t.label} accessibilityState={{ selected: on }} testID={`tab-${t.route}`}>
            {on && t.icon === 'pin' ? <PinActive /> : <Icon name={t.icon} size={25} color={on ? C.ink : C.text2} />}
            {n > 0 && <View style={st.badge}><Text style={st.badgeText}>{n > 99 ? '99+' : n}</Text></View>}
          </Pressable>
        );
      })}
    </View>
  );
}

function PinActive() {
  return (
    <Svg width={25} height={25} viewBox="0 0 24 24">
      <Path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" fill={C.ink} />
      <Circle cx={12} cy={10} r={2.4} fill={C.yellow} />
    </Svg>
  );
}

const st = StyleSheet.create({
  wrap: {
    position: 'absolute', left: 16, right: 16, height: 68, borderRadius: 34, backgroundColor: C.bg, flexDirection: 'row', alignItems: 'center',
    shadowColor: C.ink, shadowOpacity: 0.1, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },
  pill: { position: 'absolute', left: 0, top: 11, width: PILL_W, height: 46, borderRadius: 23, backgroundColor: C.yellow },
  item: { flex: 1, height: 68, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute', top: 12, right: '50%', marginRight: -24, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.yellow,
    borderWidth: 2, borderColor: C.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
  },
  badgeText: { fontFamily: F.heavy, fontSize: 11, color: C.ink },
});
