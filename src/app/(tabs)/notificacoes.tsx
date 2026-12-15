import { useState } from 'react';
import { ActivityIndicator, Pressable, SectionList, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useNotificationState } from '@/context/NotificationProvider';
import { Avatar, useProfile } from '@/components/ContactRow';
import { Icon, type IconName } from '@/components/Icon';
import { Enter } from '@/components/Motion';
import { PressScale, Screen } from '@/components/ui';
import { useTabBarSpace } from '@/components/TabBar';
import type { Activity } from '@/lib/notificationState';
import { friendlyError } from '@/lib/errors';
import { F, useTheme, makeStyles } from '@/theme';

function group(t: number) {
  const d = new Date(t), now = new Date(), y = new Date(); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Hoje';
  if (d.toDateString() === y.toDateString()) return 'Ontem';
  return 'Anteriores';
}
function kind(e: Activity): IconName {
  if (e.key.startsWith('like:')) return 'heart';
  if (e.key.startsWith('request:')) return 'mail';
  if (e.key.startsWith('accepted:')) return 'chat';
  if (e.key.startsWith('view:')) return 'eye';
  if (/álbum|album/i.test(e.message)) return 'lock';
  return 'bell';
}

// Notificações igual ao protótipo: grupos Hoje/Ontem, foto com selo do tipo, fundo amarelo claro e ponto quando não lida.
export default function Notificacoes() {
  const { C } = useTheme(); const st = useSt();
  const tabSpace = useTabBarSpace();
  const router = useRouter(), state = useNotificationState();
  const [error, setError] = useState('');
  const sections = ['Hoje', 'Ontem', 'Anteriores'].map((title) => ({ title, data: state.events.filter((e) => group(e.time) === title) })).filter((s) => s.data.length);
  function open(e: Activity) {
    if (!state.isRead(e)) void state.mark([e.key]).catch((x) => setError(friendlyError(x)));
    if (e.key.startsWith('request:')) router.push('/solicitacoes');
    else if (e.requestId) router.push({ pathname: '/chat/[id]', params: { id: e.requestId } });
    else router.push({ pathname: '/pessoa/[uid]', params: { uid: e.other } });
  }
  let n = 0;
  return (
    <Screen>
      <View style={st.header}>
        <Enter kind="drop"><Icon name="bell" size={28} stroke={2.2} /></Enter>
        <Enter kind="drop" delay={30} style={{ flex: 1 }}><Text style={st.title} accessibilityRole="header" numberOfLines={1}>Notificações</Text></Enter>
        {state.unread ? <Enter kind="drop" delay={60}><PressScale onPress={() => void state.markAll().catch((x) => setError(friendlyError(x)))} label="Marcar como lidas" style={st.readAll}><Text style={st.readAllText} numberOfLines={1}>Marcar lidas</Text></PressScale></Enter> : null}
      </View>
      {error || state.error ? <Text style={st.err}>{error || state.error}</Text> : null}
      <SectionList
        sections={sections}
        keyExtractor={(e) => e.key}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: tabSpace + 40 }}
        renderSectionHeader={({ section }) => <Text style={st.group}>{section.title}</Text>}
        renderItem={({ item }) => <Enter kind="up" delay={Math.min(n++, 10) * 50}><Row e={item} unread={!state.isRead(item)} onPress={() => open(item)} /></Enter>}
        ListEmptyComponent={state.loading ? <ActivityIndicator color={C.ink} style={{ marginTop: 40 }} /> : <Enter kind="fade" style={st.empty}>
          <View style={st.emptyIcon}><Icon name="bell" size={40} /></View>
          <Text style={st.emptyTitle}>Nenhuma notificação</Text>
          <Text style={st.emptyText}>Curtidas, pedidos de conversa e visitas aparecem aqui.</Text>
        </Enter>}
      />
    </Screen>
  );
}

function Row({ e, unread, onPress }: { e: Activity; unread: boolean; onPress: () => void }) {
  const { C } = useTheme(); const st = useSt();
  const { profile } = useProfile(e.other);
  const time = new Date(e.time).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const text = e.message.charAt(0).toLowerCase() + e.message.slice(1);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.row, unread ? { backgroundColor: C.notice } : null, pressed ? { backgroundColor: C.line } : null]} accessibilityRole="button">
      <View>
        <Avatar uri={profile?.photoURL} size={52} />
        <View style={st.kind}><Icon name={kind(e)} size={14} stroke={2.4} color={C.onYellow} /></View>
      </View>
      <Text style={st.text}><Text style={st.who}>{profile?.displayName ?? 'Alguém'}</Text> {text}{'\n'}<Text style={st.time}>{time}</Text></Text>
      {unread ? <Enter kind="pop"><View style={st.dot} /></Enter> : null}
    </Pressable>
  );
}

const useSt = makeStyles(({ C }) => ({
  header: { paddingTop: 14, paddingLeft: 20, paddingRight: 16, paddingBottom: 6, flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontFamily: F.heavy, fontSize: 28, letterSpacing: -0.7, color: C.ink },
  readAll: { minHeight: 40, maxWidth: 118, paddingHorizontal: 14, paddingVertical: 5, borderRadius: 20, backgroundColor: C.yellowSoft, justifyContent: 'center' },
  readAllText: { fontFamily: F.bold, fontSize: 13, lineHeight: 16, color: C.ink, textAlign: 'center' },
  err: { marginHorizontal: 20, fontFamily: F.regular, fontSize: 13, color: C.danger },
  group: { marginTop: 18, marginBottom: 6, fontFamily: F.bold, fontSize: 15, color: C.text2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: 16 },
  kind: { position: 'absolute', right: -4, bottom: -4, width: 26, height: 26, borderRadius: 13, backgroundColor: C.yellow, borderWidth: 2, borderColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, fontFamily: F.regular, fontSize: 15, lineHeight: 21, color: C.ink },
  who: { fontFamily: F.heavy },
  time: { fontFamily: F.regular, fontSize: 13, color: C.text2 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.yellowDark },
  empty: { marginTop: 50, alignItems: 'center', gap: 8, paddingHorizontal: 30 },
  emptyIcon: { width: 96, height: 96, borderRadius: 48, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { marginTop: 6, fontFamily: F.heavy, fontSize: 18, color: C.ink, textAlign: 'center' },
  emptyText: { fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: C.text2, textAlign: 'center' },
}));
