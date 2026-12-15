import { useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { F, useTheme, makeStyles } from '@/theme';
import { FilledIcon } from './Icon';

// Painel de anexos no estilo do WhatsApp para Android: fica embaixo do campo de mensagem,
// no lugar do teclado. Uma fileira de ações e, abaixo, as 8 fotos recentes em 2 linhas de 4.
export const ATTACH_ACTIONS = [
  { key: 'camera', label: 'Câmera', color: '#DB2777', d: 'M9 3 7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3zm3 14a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-2.2a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z' },
  { key: 'gallery', label: 'Galeria', color: '#2563EB', d: 'M7 3h12a2 2 0 0 1 2 2v12h-2V5H7zM3 7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm2 11h10l-3.2-4.3-2.5 3.2-1.8-2.2zm3-7.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z' },
  { key: 'album', label: 'Álbum', color: '#7C3AED', d: 'M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3zm3 4a2 2 0 0 0-1 3.7V19h2v-1.3a2 2 0 0 0-1-3.7z' },
  { key: 'location', label: 'Local', color: '#16A34A', d: 'M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z' },
] as const;

export type AttachAction = (typeof ATTACH_ACTIONS)[number]['key'];
export const RECENT_COUNT = 8;
const GAP = 2;

/** Lado de cada quadrado para caber exatamente 4 por linha em qualquer largura. */
export function cellSize(width: number) {
  return Math.floor((width - GAP * 3) / 4);
}

type Props = {
  recents: { id: string; uri: string }[];
  photosPermission: 'granted' | 'denied' | 'undetermined';
  onAction: (a: AttachAction) => void;
  onPickRecent: (id: string) => void;
  onAskPhotos: () => void;
  onClose: () => void;
  /** Foto única: a próxima foto enviada só pode ser vista uma vez pelo contato. */
  once?: boolean;
  onToggleOnce?: () => void;
};

export function AttachPanel({ recents, photosPermission, onAction, onPickRecent, onAskPhotos, onClose, once = false, onToggleOnce }: Props) {
  const { C } = useTheme(); const st = useSt();
  const y = useRef(new Animated.Value(24)).current;
  const op = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // O painel ocupa o lugar do teclado: fecha o teclado ao abrir.
    Keyboard.dismiss();
    Animated.parallel([
      Animated.spring(y, { toValue: 0, useNativeDriver: false, speed: 16, bounciness: 4 }),
      Animated.timing(op, { toValue: 1, duration: 180, useNativeDriver: false }),
    ]).start();
  }, [y, op]);

  const shown = recents.slice(0, RECENT_COUNT);
  const [gridW, setGridW] = useState(0);
  const side = gridW ? cellSize(gridW) : 0;

  return (
    <Animated.View style={[st.panel, { opacity: op, transform: [{ translateY: y }] }]} accessibilityLabel="Enviar" testID="attach-panel">
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar anexos" style={st.handleHit} testID="attach-close">
        <View style={st.handle} />
      </Pressable>
      <View style={st.row} testID="attach-row">
        {ATTACH_ACTIONS.map((a) => (
          <Pressable key={a.key} onPress={() => onAction(a.key)} accessibilityRole="button" accessibilityLabel={a.label} style={st.action} testID={`attach-${a.key}`}>
            {({ pressed }) => (
              <>
                <View style={[st.actionPill, pressed ? { backgroundColor: C.line } : null]}><FilledIcon d={a.d} color={a.color} /></View>
                <Text style={st.actionLabel} numberOfLines={1}>{a.label}</Text>
              </>
            )}
          </Pressable>
        ))}
      </View>
      {onToggleOnce ? (
        <Pressable onPress={onToggleOnce} accessibilityRole="switch" accessibilityState={{ checked: once }} accessibilityLabel="Visualização única" style={[st.once, once ? st.onceOn : null]} testID="attach-once">
          <View style={[st.onceBadge, once ? { backgroundColor: C.ink } : null]}><Text style={[st.onceBadgeText, once ? { color: C.bg } : null]}>1</Text></View>
          <Text style={st.onceText}>{once ? 'Próxima foto: visualização única' : 'Visualização única'}</Text>
        </Pressable>
      ) : null}
      {photosPermission === 'granted' ? (
        <View style={st.grid} testID="attach-grid" onLayout={(e) => setGridW(e.nativeEvent.layout.width)}>
          {shown.map((p) => (
            <Pressable key={p.id} onPress={() => onPickRecent(p.id)} accessibilityRole="button" accessibilityLabel="Enviar foto recente" style={[st.cell, side ? { width: side, height: side } : { width: '24%', aspectRatio: 1 }]}>
              <Image source={{ uri: p.uri }} style={st.img} contentFit="cover" transition={150} />
            </Pressable>
          ))}
          {shown.length === 0 && <Text style={st.empty}>Nenhuma foto no aparelho.</Text>}
        </View>
      ) : (
        <Pressable onPress={onAskPhotos} accessibilityRole="button" style={st.ask}>
          <Text style={st.askText}>{photosPermission === 'denied' ? 'Acesso às fotos negado. Toque para abrir os ajustes.' : 'Permitir acesso às fotos para ver as recentes'}</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

const useSt = makeStyles(({ C }) => ({
  panel: { backgroundColor: C.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingTop: 2, gap: 14,
    shadowColor: C.shadow, shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: -8 }, elevation: 6 },
  handleHit: { alignSelf: 'center', width: 80, height: 22, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: C.borderStrong },
  row: { flexDirection: 'row', gap: 8, paddingHorizontal: 12 },
  action: { flex: 1, alignItems: 'center', gap: 8 },
  actionPill: { alignSelf: 'stretch', height: 52, borderRadius: 26, borderWidth: 1.5, borderColor: C.border, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { fontFamily: F.semibold, fontSize: 14, color: C.text2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, paddingBottom: 6, justifyContent: 'space-between', rowGap: GAP },
  cell: { backgroundColor: C.border, overflow: 'hidden' },
  img: { width: '100%', height: '100%' },
  empty: { padding: 16, fontFamily: F.regular, fontSize: 14, color: C.text3 },
  once: { alignSelf: 'flex-start', marginHorizontal: 12, height: 36, paddingLeft: 6, paddingRight: 14, borderRadius: 18, borderWidth: 1.5, borderColor: C.border, flexDirection: 'row', alignItems: 'center', gap: 8 },
  onceOn: { borderColor: C.yellow, backgroundColor: C.yellowSoft },
  onceBadge: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  onceBadgeText: { fontFamily: F.bold, fontSize: 12, color: C.ink },
  onceText: { fontFamily: F.semibold, fontSize: 14, color: C.ink },
  ask: { marginHorizontal: 12, marginBottom: 12, padding: 14, borderRadius: 16, backgroundColor: C.field },
  askText: { fontFamily: F.semibold, fontSize: 14, color: C.ink, textAlign: 'center' },
}));
