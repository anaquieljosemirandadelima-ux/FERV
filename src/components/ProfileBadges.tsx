import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '@/theme';

/** Selo amarelo de perfil verificado (estrela recortada com check, como no protótipo). */
export function VerifiedBadge({ size = 20 }: { size?: number }) {
  const { C } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="Perfil verificado">
      <Path d="M12 1.8l2.6 1.9 3.2-.2 1 3 2.7 1.8-1 3.1 1 3.1-2.7 1.8-1 3-3.2-.2L12 22.2l-2.6-1.9-3.2.2-1-3-2.7-1.8 1-3.1-1-3.1 2.7-1.8 1-3 3.2.2z" fill={C.yellow} />
      <Path d="M8 12.2l2.7 2.7L16.2 9.4" fill="none" stroke={C.onYellow} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** Raio de "Disponível agora" (fundo amarelo redondo). */
export function BoltBadge({ size = 26 }: { size?: number }) {
  const { C } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Disponível agora">
      <Svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24"><Path d="M13 2L4 14h7l-1 8 9-12h-7z" fill={C.onYellow} /></Svg>
    </View>
  );
}

/** Bolinha de presença: verde cheia = online; anel branco vazio = não está online agora. */
export function OnlineDot({ online, size = 18 }: { online: boolean; size?: number }) {
  const { C } = useTheme();
  return <View accessibilityLabel={online ? 'Online' : 'Offline'} style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: online ? C.online : 'rgba(255,255,255,.25)' }} />;
}
