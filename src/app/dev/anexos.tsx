import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { AttachPanel, type AttachAction } from '@/components/AttachPanel';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/ui';
import { F, useTheme, makeStyles } from '@/theme';

// Tela só de desenvolvimento (não aparece na versão de produção) para conferir o painel de anexos.
// As fotos aqui são quadrados coloridos de teste, não fotos reais.
const TEST = ['#FDE68A', '#FCA5A5', '#A7F3D0', '#BFDBFE', '#DDD6FE', '#FBCFE8', '#FED7AA', '#D1D5DB'].map((c, i) => ({
  id: String(i),
  uri: `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="${c}"/></svg>`)}`,
}));

export default function DevAnexos() {
  const { C } = useTheme(); const st = useSt();
  const [open, setOpen] = useState(true);
  const [last, setLast] = useState('nenhuma');
  return (
    <Screen edges={['top', 'bottom']}>
      <View style={{ flex: 1, padding: 16 }}><Text style={{ fontFamily: F.semibold, color: C.text2 }}>Teste do painel · última ação: {last}</Text></View>
      <View style={st.composer}>
        <Pressable onPress={() => setOpen(!open)} accessibilityLabel={open ? 'Fechar anexos' : 'Anexar'} style={[st.plus, { transform: [{ rotate: open ? '45deg' : '0deg' }] }]} testID="plus">
          <Icon name="plus" size={28} />
        </Pressable>
        <TextInput placeholder="Mensagem" onFocus={() => setOpen(false)} style={st.input} placeholderTextColor={C.muted} />
      </View>
      {open && <AttachPanel recents={TEST} photosPermission="granted" onAction={(a: AttachAction) => setLast(a)} onPickRecent={(id) => setLast('foto ' + id)} onAskPhotos={() => {}} onClose={() => setOpen(false)} />}
    </Screen>
  );
}

const useSt = makeStyles(({ C }) => ({
  composer: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10 },
  plus: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, height: 46, borderRadius: 23, backgroundColor: C.field, paddingHorizontal: 16, fontFamily: F.regular, fontSize: 16 },
}));
