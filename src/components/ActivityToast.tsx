import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F } from '@/theme';
import { Icon } from './Icon';

/** Aviso automático e discreto: aparece sozinho quando chega atividade nova e some em 4 s. */
export function ActivityToast({ unread, onOpen }: { unread: number; onOpen: () => void }) {
  const top = useSafeAreaInsets().top, y = useRef(new Animated.Value(0)).current;
  const last = useRef(0), [show, setShow] = useState(false);
  useEffect(() => {
    const grew = unread > last.current; last.current = unread;
    if (!grew) return;
    setShow(true);
    Animated.timing(y, { toValue: 1, duration: 250, useNativeDriver: true }).start();
    const t = setTimeout(() => Animated.timing(y, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => setShow(false)), 4000);
    return () => clearTimeout(t);
  }, [unread, y]);
  if (!show) return null;
  return (
    <Animated.View style={[st.wrap, { top: top + 8, opacity: y, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }) }] }]}>
      <Pressable onPress={() => { setShow(false); onOpen(); }} style={st.pill} accessibilityRole="button" accessibilityLabel="Há uma atividade nova. Toque para ver.">
        <Icon name="flame" size={18} color="#FFFFFF" />
        <Text style={st.text}>Há uma atividade nova</Text>
      </Pressable>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#4A0016', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10 },
  text: { fontFamily: F.bold, fontSize: 14, color: '#FFFFFF' },
});
