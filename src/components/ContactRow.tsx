import { useEffect, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Icon } from './Icon';
import { PressScale } from './ui';
import { watchRelationProfile } from '@/lib/social';
import { watchPresence } from '@/lib/notificationState';
import type { PublicProfile } from '@/lib/profile';
import { rememberPerson } from '@/lib/personCache';
import { F, useTheme, makeStyles } from '@/theme';

export function shortTime(ms: number) {
  if (!ms) return '';
  const d = new Date(ms), now = new Date(), y = new Date(); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === y.toDateString()) return 'Ontem';
  if (now.getTime() - ms < 6 * 86400000) { const w = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''); return w.charAt(0).toUpperCase() + w.slice(1, 3); }
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export function useProfile(uid: string) {
  const [profile, setProfile] = useState<PublicProfile | null>(null), [checked, setChecked] = useState(false);
  useEffect(() => { let live = true; setProfile(null); setChecked(false); if (!uid) return; const stop = watchRelationProfile(uid, (p) => { if (live) { setProfile(p); setChecked(true); if (p) rememberPerson(uid, { profile: p }); } }, () => { if (live) { setProfile(null); setChecked(true); } }); return () => { live = false; stop(); }; }, [uid]);
  return { profile, checked };
}

export function Avatar({ uri, size, online, ring }: { uri: string | null | undefined; size: number; online?: boolean; ring?: boolean }) {
  const { C } = useTheme(); const st = useSt();
  const inner = ring ? size - 8 : size;
  return (
    <View style={{ width: size, height: size }}>
      <View style={ring ? { width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: C.yellow, alignItems: 'center', justifyContent: 'center' } : null}>
        {uri ? <Image source={{ uri }} style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: C.field }} contentFit="cover" transition={300} accessible={false} />
          : <View style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name="user" size={inner * 0.42} color={C.text2} /></View>}
      </View>
      {online ? <View style={[st.online, { width: size * 0.28, height: size * 0.28, borderRadius: size * 0.14 }]} /> : null}
    </View>
  );
}

/** Linha da lista de conversas (como no protótipo: foto 64, nome, horário e prévia). */
export function ContactRow({ uid, time, subtitle, muted, last, onPress, onName, right }: {
  uid: string; time: number; subtitle: string; muted?: boolean; last?: boolean; onPress: () => void; onName?: (name: string) => void; right?: ReactNode;
}) {
  const { C } = useTheme(); const st = useSt();
  const { profile } = useProfile(uid);
  const [online, setOnline] = useState(false);
  useEffect(() => { setOnline(false); if (!uid) return; return watchPresence(uid, setOnline); }, [uid]);
  useEffect(() => { if (profile) onName?.(profile.displayName); }, [profile?.displayName]);
  return (
    <PressScale onPress={onPress} label={'Conversa com ' + (profile?.displayName ?? 'contato')} style={st.row}>
      <Avatar uri={profile?.photoURL} size={64} online={online} />
      <View style={[st.body, last ? null : st.divider]}>
        <View style={st.line}>
          <View style={st.nameBox}><Text style={st.name} numberOfLines={1}>{profile?.displayName ?? ' '}</Text>{muted ? <Icon name="belloff" size={16} color={C.text2} /> : null}</View>
          <Text style={st.time}>{shortTime(time)}</Text>
        </View>
        <View style={st.line}><Text style={st.sub} numberOfLines={1}>{subtitle}</Text>{right}</View>
      </View>
    </PressScale>
  );
}

const useSt = makeStyles(({ C }) => ({
  row: { flexDirection: 'row', gap: 14, alignItems: 'center', paddingHorizontal: 20 },
  body: { flex: 1, minWidth: 0, paddingVertical: 12, gap: 4 },
  divider: { borderBottomWidth: 1, borderColor: C.line },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  nameBox: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  name: { fontFamily: F.bold, fontSize: 19, letterSpacing: -0.2, color: C.ink, flexShrink: 1 },
  time: { fontFamily: F.regular, fontSize: 15, color: C.text2 },
  sub: { flex: 1, fontFamily: F.regular, fontSize: 16, color: C.ink2 },
  online: { position: 'absolute', right: 0, bottom: 1, backgroundColor: C.online, borderWidth: 3, borderColor: C.bg },
}));
