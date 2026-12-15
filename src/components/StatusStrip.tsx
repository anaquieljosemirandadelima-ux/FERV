import { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Icon, type IconName } from './Icon';
import { Enter } from './Motion';
import { PressScale, PrimaryButton, Sheet } from './ui';
import { watchRelationProfile } from '@/lib/social';
import { cardPhoto, type PublicProfile } from '@/lib/profile';
import { isLive, mutedStatuses, postStatus, STATUS_COLORS, STATUS_TEXT_MAX, watchStatusIndex } from '@/lib/statuses';
import { pickImage } from '@/lib/imageData';
import { friendlyError } from '@/lib/errors';
import { serverNow } from '@/lib/serverClock';
import { F, useTheme, makeStyles } from '@/theme';

const RINGS = ['#8B5CF6', '#EC4899', '#F97316', '#EF4444'];
const NEW: { id: 'camera' | 'gallery' | 'text'; label: string; icon: IconName; bg: string }[] = [
  { id: 'camera', label: 'Câmera', icon: 'camera', bg: '#FEF3C7' },
  { id: 'gallery', label: 'Galeria', icon: 'img', bg: '#FCE7F3' },
  { id: 'text', label: 'Texto', icon: 'edit', bg: '#EDE9FE' },
];

// Faixa "Status · 24h" da aba Conversas (protótipo): Meu status + contatos com status ativo.
export function StatusStrip({ uid, contacts }: { uid: string; contacts: string[] }) {
  const { C } = useTheme(); const st = useSt();
  const router = useRouter();
  const [latest, setLatest] = useState<Record<string, number>>({}), [muted, setMuted] = useState<string[]>([]), [names, setNames] = useState<Record<string, PublicProfile | null>>({});
  const [open, setOpen] = useState(false), [writing, setWriting] = useState(false), [text, setText] = useState(''), [color, setColor] = useState<string>(STATUS_COLORS[0]);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const key = [uid, ...contacts].sort().join(',');
  useEffect(() => { if (!uid) return; return watchStatusIndex(key.split(','), setLatest); }, [key]);
  useEffect(() => { if (uid) void mutedStatuses(uid).then(setMuted); }, [uid, open]);
  const now = serverNow();
  const active = contacts.filter((c) => isLive(latest[c] ?? 0, now) && !muted.includes(c)).sort((a, b) => (latest[b] ?? 0) - (latest[a] ?? 0));
  const activeKey = active.join(',');
  useEffect(() => {
    const stops = active.map((id) => watchRelationProfile(id, (p) => setNames((x) => ({ ...x, [id]: p })), () => {}));
    return () => stops.forEach((s) => s());
  }, [activeKey]);
  const mine = isLive(latest[uid] ?? 0, now);
  const view = (who: string) => router.push({ pathname: '/status/[uid]', params: { uid: who, list: who === uid ? uid : activeKey } });

  async function publish(kind: 'camera' | 'gallery' | 'text') {
    setBusy(true); setError('');
    try {
      if (kind === 'text') { await postStatus(uid, 'text', null, text, color); setText(''); setWriting(false); setOpen(false); }
      else { const p = await pickImage(kind); if (!p) return; await postStatus(uid, 'image', p.data, '', STATUS_COLORS[0]); setOpen(false); }
    } catch (e) { setError(friendlyError(e)); } finally { setBusy(false); }
  }

  return (
    <View>
      <Text style={st.label}>Status · 24h</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.row}>
        <View style={st.item}>
          <PressScale onPress={() => (mine ? view(uid) : setOpen(true))} label={mine ? 'Ver meu status' : 'Novo status'} style={[st.mine, mine ? { borderWidth: 3, borderColor: C.yellow } : null]}>
            <Icon name="plus" size={30} stroke={2} />
          </PressScale>
          {mine ? <PressScale onPress={() => setOpen(true)} label="Novo status" style={st.addSmall}><Icon name="plus" size={14} stroke={3} color={C.onYellow} /></PressScale> : null}
          <Text style={st.name} numberOfLines={1}>Meu status</Text>
        </View>
        {active.map((id, i) => {
          const p = names[id];
          return (
            <Enter key={id} kind="rise" delay={i * 60} style={st.item}>
              <PressScale onPress={() => view(id)} label={'Status de ' + (p?.displayName ?? 'contato')} style={[st.ring, { borderColor: RINGS[i % RINGS.length] }]}>
                {p && cardPhoto(p) ? <Image source={{ uri: cardPhoto(p)! }} style={st.avatar} contentFit="cover" /> : <View style={[st.avatar, { backgroundColor: RINGS[i % RINGS.length] }]} />}
              </PressScale>
              <Text style={[st.name, { fontFamily: F.bold, color: C.ink }]} numberOfLines={1}>{p?.displayName ?? ' '}</Text>
            </Enter>
          );
        })}
      </ScrollView>
      <Sheet open={open} onClose={() => { if (!busy) { setOpen(false); setWriting(false); setError(''); } }} title="Novo status">
        <Text style={st.hint}>Some em 24 horas. Só seus contatos veem.</Text>
        {writing ? <View style={{ gap: 10 }}>
          <View style={[st.preview, { backgroundColor: color }]}>
            <TextInput value={text} onChangeText={setText} maxLength={STATUS_TEXT_MAX} multiline placeholder="Escreva algo…" placeholderTextColor="rgba(255,255,255,.7)" style={[st.previewText, color === '#FACC15' ? { color: C.onYellow } : null]} accessibilityLabel="Texto do status" />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>{STATUS_COLORS.map((c) => <PressScale key={c} onPress={() => setColor(c)} label={'Cor ' + c} style={[st.swatch, { backgroundColor: c, borderWidth: color === c ? 3 : 0 }]}><View /></PressScale>)}</View>
          <PrimaryButton title="Publicar" loading={busy} disabled={!text.trim()} onPress={() => void publish('text')} />
        </View> : <View style={st.grid}>
          {NEW.map((n) => <PressScale key={n.id} onPress={() => (n.id === 'text' ? setWriting(true) : void publish(n.id))} disabled={busy} label={n.label} style={[st.opt, { backgroundColor: n.bg }]}>
            <Icon name={n.icon} size={28} color={C.onYellow} /><Text style={st.optText}>{n.label}</Text>
          </PressScale>)}
        </View>}
        {mine && !writing ? <PressScale onPress={() => { setOpen(false); view(uid); }} label="Ver meu status" style={st.link}><Text style={st.linkText}>Ver meu status</Text></PressScale> : null}
        {busy && !writing ? <Text style={st.hint}>Enviando…</Text> : null}
        {error ? <Text style={st.err}>{error}</Text> : null}
      </Sheet>
    </View>
  );
}

const useSt = makeStyles(({ C }) => ({
  label: { marginTop: 14, marginHorizontal: 20, fontFamily: F.heavy, fontSize: 15, color: C.text2 },
  row: { gap: 14, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6 },
  item: { width: 72, alignItems: 'center', gap: 6 },
  mine: { width: 70, height: 70, borderRadius: 35, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
  addSmall: { position: 'absolute', top: 48, right: 2, width: 24, height: 24, borderRadius: 12, backgroundColor: C.yellow, borderWidth: 2, borderColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 70, height: 70, borderRadius: 35, borderWidth: 3, padding: 3, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 58, height: 58, borderRadius: 29, backgroundColor: C.field },
  name: { fontFamily: F.regular, fontSize: 13, color: C.text2, maxWidth: 72 },
  hint: { fontFamily: F.regular, fontSize: 14, color: C.text2 },
  grid: { flexDirection: 'row', gap: 10 },
  opt: { flex: 1, height: 96, borderRadius: 20, alignItems: 'center', justifyContent: 'center', gap: 8 },
  optText: { fontFamily: F.semibold, fontSize: 15, color: C.ink },
  preview: { height: 180, borderRadius: 20, padding: 16, justifyContent: 'center' },
  previewText: { fontFamily: F.heavy, fontSize: 22, color: '#FFFFFF', textAlign: 'center' },
  swatch: { width: 34, height: 34, borderRadius: 17, borderColor: C.ink },
  link: { alignSelf: 'center', height: 40, justifyContent: 'center' },
  linkText: { fontFamily: F.bold, fontSize: 15, color: C.amber },
  err: { fontFamily: F.regular, fontSize: 13, color: C.danger },
}));
