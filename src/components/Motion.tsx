import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from '@/lib/useReducedMotion';

// Curvas do protótipo aprovado: cubic-bezier(.16,1,.3,1) e cubic-bezier(.2,.9,.3,1.4).
export const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const EASE_POP = Easing.bezier(0.2, 0.9, 0.3, 1.4);

type Kind = 'rise' | 'up' | 'fade' | 'pop' | 'drop' | 'sheet';

/** Entrada animada (mesmas animações "rise", "in", "fade", "popin", "drop" e "sheet" do protótipo). */
export function Enter({ kind = 'rise', delay = 0, duration, style, children }: {
  kind?: Kind; delay?: number; duration?: number; style?: StyleProp<ViewStyle>; children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) { v.setValue(1); return; }
    const d = duration ?? (kind === 'up' ? 550 : kind === 'pop' ? 320 : kind === 'fade' ? 300 : kind === 'sheet' ? 380 : kind === 'drop' ? 280 : 420);
    const a = Animated.timing(v, { toValue: 1, duration: d, delay, easing: kind === 'pop' ? EASE_POP : EASE_OUT, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [v, reduced, kind, delay, duration]);
  const transform =
    kind === 'rise' ? [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }]
    : kind === 'up' ? [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1] }) }]
    : kind === 'pop' ? [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['-20deg', '0deg'] }) }]
    : kind === 'drop' ? [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }]
    : kind === 'sheet' ? [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [600, 0] }) }]
    : [];
  const opacity = kind === 'sheet' ? 1 : v.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' });
  return <Animated.View style={[style, { opacity, transform }]}>{children}</Animated.View>;
}

/** Anel que se expande e some (".ringw" do protótipo). */
export function Ripple({ size, color, delay = 0 }: { size: number; color: string; delay?: number }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.delay(delay),
      Animated.timing(v, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [v, reduced, delay]);
  if (reduced) return null;
  return (
    <Animated.View pointerEvents="none" style={{
      position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: color,
      opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
      transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }],
    }} />
  );
}

/** Pulso contínuo de escala (".zap"). */
export function Pulse({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [v, reduced]);
  return <Animated.View style={[style, { transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }) }] }]}>{children}</Animated.View>;
}
