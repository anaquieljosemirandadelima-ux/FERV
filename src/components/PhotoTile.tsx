import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Icon } from './Icon';
import { PressScale } from './ui';
import { F, useTheme, makeStyles } from '@/theme';

// Cartão de foto com degradê, nome e coração (Perto e Curtidas do protótipo).
export function PhotoTile({ width, height, name, photo, detail, liked, onOpen, onLike, big }: {
  width: number; height: number; name: string; photo: string | null; detail?: string; liked: boolean; onOpen: () => void; onLike: () => void; big?: boolean;
}) {
  const { C } = useTheme(); const st = useSt();
  const heart = big ? 40 : 32;
  return (
    <PressScale onPress={onOpen} label={'Ver perfil de ' + name} style={[st.tile, { width, height, borderRadius: big ? 20 : 18 }]}>
      {photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={450} accessible={false} />
        : <View style={[StyleSheet.absoluteFill, st.noPhoto]}><Icon name="user" size={40} color={C.muted} /></View>}
      <Svg style={[st.shade, { height: big ? 110 : 96 }]} width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 1 1">
        <Defs><LinearGradient id="t" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#000" stopOpacity={0} /><Stop offset="1" stopColor="#000" stopOpacity={0.72} /></LinearGradient></Defs>
        <Rect x="0" y="0" width="1" height="1" fill="url(#t)" />
      </Svg>
      <View style={[st.info, { left: big ? 12 : 10, bottom: big ? 12 : 10, right: heart + 14 }]} pointerEvents="none">
        <Text style={[st.name, big ? { fontSize: 20 } : null]} numberOfLines={1}>{name}</Text>
        {detail ? <View style={st.row}><Icon name="pin" size={14} color="#FFFFFF" stroke={2.2} /><Text style={st.detail} numberOfLines={1}>{detail}</Text></View> : null}
      </View>
      <PressScale onPress={onLike} label={(liked ? 'Descurtir ' : 'Curtir ') + name} style={[st.heart, { width: heart, height: heart, borderRadius: heart / 2, right: big ? 10 : 8, bottom: big ? 12 : 10, backgroundColor: liked ? C.yellow : 'rgba(255,255,255,.85)' }]}>
        <Svg width={big ? 20 : 18} height={big ? 20 : 18} viewBox="0 0 24 24"><Path d="M12 20s-8-5-8-10.5A4.5 4.5 0 0 1 12 6.7a4.5 4.5 0 0 1 8 2.8C20 15 12 20 12 20z" fill={liked ? C.onYellow : 'none'} stroke={C.onYellow} strokeWidth={2.2} strokeLinejoin="round" /></Svg>
      </PressScale>
    </PressScale>
  );
}

const useSt = makeStyles(({ C }) => ({
  tile: { overflow: 'hidden', backgroundColor: C.border },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  info: { position: 'absolute', gap: 2 },
  name: { fontFamily: F.heavy, fontSize: 19, letterSpacing: -0.3, color: '#FFFFFF' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  detail: { fontFamily: F.regular, fontSize: 13, color: '#FFFFFF', flexShrink: 1 },
  heart: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
}));
