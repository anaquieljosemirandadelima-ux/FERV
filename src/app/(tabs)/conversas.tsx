import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { usePreviews } from '@/lib/chatPreview';
import { watchAllPreferences, type Preferences } from '@/lib/chat';
import { useAuth } from '@/context/AuthProvider';
import { usePrivateList, useRelations } from '@/components/SocialUI';
import { ContactRow } from '@/components/ContactRow';
import { StatusStrip } from '@/components/StatusStrip';
import { Icon } from '@/components/Icon';
import { Enter } from '@/components/Motion';
import { PressScale, Screen } from '@/components/ui';
import { TAB_BAR_SPACE, useTabBarSpace } from '@/components/TabBar';
import { acceptedContacts, otherParty, requestTime, visibleRelations } from '@/lib/interactions';
import { normalizeSearch } from '@/lib/discovery';
import { watchRelationProfile } from '@/lib/social';
import { F, useTheme, makeStyles } from '@/theme';

// Conversas igual ao protótipo: título grande, botão de solicitações com contador, busca e lista com foto.
export default function Conversas() {
  const { C } = useTheme(); const st = useSt();
  const tabSpace = useTabBarSpace();
  const uid = useAuth().user?.uid ?? '', router = useRouter();
  const [prefs, setPrefs] = useState<Record<string, Preferences>>({}), [archived, setArchived] = useState(false), [q, setQ] = useState(''), [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => { setPrefs({}); if (!uid) return; return watchAllPreferences(uid, setPrefs, () => {}); }, [uid]);
  const rel = useRelations('requests', uid), blocks = usePrivateList('blocks', uid);
  const sent = visibleRelations(uid, rel.sent, blocks.ids), received = visibleRelations(uid, rel.received, blocks.ids);
  const incoming = received.filter((x) => x.status === 'pending').length;
  const all = blocks.loading || blocks.error ? [] : acceptedContacts(uid, [...sent, ...received]);
  const archivedCount = all.filter((r) => !!prefs[r.id]?.archived).length;
  const others = all.map((r) => otherParty(uid, r)).sort().join(',');
  // Nomes para a busca carregados para todas as conversas, não só as linhas já desenhadas.
  useEffect(() => {
    const ids = others ? others.split(',') : [];
    const stops = ids.map((id) => watchRelationProfile(id, (p) => setNames((x) => (p && x[id] !== p.displayName ? { ...x, [id]: p.displayName } : x)), () => {}));
    return () => stops.forEach((s) => s());
  }, [others]);
  const query = normalizeSearch(q);
  const rows = all.filter((r) => !!prefs[r.id]?.archived === archived).filter((r) => !query || normalizeSearch(names[otherParty(uid, r)] ?? '').includes(query));
  const [tick, setTick] = useState(0);
  useFocusEffect(useCallback(() => { setTick((t) => t + 1); }, []));
  const previews = usePreviews(uid, rows.slice(0, 30).map((r) => r.id), tick);
  const loading = rel.loading || blocks.loading;
  return (
    <Screen>
      <View style={st.header}>
        <Enter kind="drop" style={{ flex: 1 }}><Text style={st.title} accessibilityRole="header">{archived ? 'Arquivadas' : 'Conversas'}</Text></Enter>
        <Enter kind="drop" delay={40}>
          <PressScale onPress={() => router.push('/solicitacoes')} label={'Solicitações de mensagens' + (incoming ? ': ' + incoming + ' novas' : '')} style={st.reqBtn}>
            <Icon name="mail" size={22} stroke={2.2} />
            {incoming ? <Enter kind="pop" style={st.badge}><Text style={st.badgeText}>{incoming > 99 ? '99+' : incoming}</Text></Enter> : null}
          </PressScale>
        </Enter>
      </View>
      <Enter kind="rise" delay={60} style={st.search}>
        <Icon name="search" size={20} color={C.text2} />
        <TextInput value={q} onChangeText={setQ} placeholder="Buscar conversas" placeholderTextColor={C.muted} style={st.input} accessibilityLabel="Buscar conversas" />
        {q ? <Enter kind="pop"><PressScale onPress={() => setQ('')} label="Limpar busca" style={st.clear}><Icon name="x" size={16} stroke={2.6} /></PressScale></Enter> : null}
      </Enter>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={!archived && !query && uid ? <StatusStrip uid={uid} contacts={others ? others.split(",") : []} /> : undefined}
        contentContainerStyle={{ paddingTop: 6, paddingBottom: tabSpace + 40 }}
        renderItem={({ item, index }) => {
          const other = otherParty(uid, item), p = prefs[item.id];
          return (
            <Enter kind="up" delay={Math.min(index, 10) * 50}>
              <ContactRow uid={other} time={previews[item.id]?.at ?? requestTime(item)} subtitle={previews[item.id] ? (previews[item.id].mine ? 'Você: ' : '') + previews[item.id].text : p?.muted ? 'Silenciada · toque para abrir' : 'Toque para conversar'} muted={p?.muted} last={index === rows.length - 1}
                onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })} />
            </Enter>
          );
        }}
        ListEmptyComponent={loading ? <ActivityIndicator color={C.ink} style={{ marginTop: 40 }} /> : (
          <Enter kind="fade" style={st.empty}>
            <View style={st.emptyIcon}><Icon name="chat" size={40} /></View>
            <Text style={st.emptyTitle}>{query ? 'Nenhuma conversa encontrada.' : archived ? 'Nenhuma conversa arquivada' : 'Nenhuma conversa ainda'}</Text>
            {!query && !archived ? <Text style={st.emptyText}>Toque em alguém em Pessoas por perto e peça para conversar.</Text> : null}
            {!query && !archived ? <PressScale onPress={() => router.navigate('/(tabs)/perto')} label="Ver pessoas por perto" style={st.emptyCta}><Text style={st.emptyCtaText}>Ver pessoas por perto</Text></PressScale> : null}
          </Enter>
        )}
        ListFooterComponent={(archivedCount || archived) ? (
          <PressScale onPress={() => setArchived((v) => !v)} label={archived ? 'Voltar às conversas' : 'Arquivadas'} style={st.archived}>
            <Icon name={archived ? 'back' : 'albums'} size={18} color={C.text2} /><Text style={st.archivedText}>{archived ? 'Voltar às conversas' : 'Arquivadas (' + archivedCount + ')'}</Text>
          </PressScale>
        ) : undefined}
      />
      {rel.error || blocks.error ? <Text style={[st.err, { bottom: tabSpace + 20 }]}>{rel.error || blocks.error}</Text> : null}
    </Screen>
  );
}

const useSt = makeStyles(({ C }) => ({
  header: { paddingTop: 14, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 4 },
  title: { fontFamily: F.heavy, fontSize: 32, letterSpacing: -0.8, color: C.ink },
  reqBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -3, right: -3, minWidth: 22, height: 22, borderRadius: 11, backgroundColor: C.yellow, borderWidth: 2, borderColor: C.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  badgeText: { fontFamily: F.heavy, fontSize: 12, color: C.onYellow },
  search: { marginTop: 10, marginHorizontal: 20, height: 46, borderRadius: 23, backgroundColor: C.field, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 8 },
  input: { flex: 1, minWidth: 0, fontFamily: F.regular, fontSize: 16, color: C.ink, height: 46 },
  clear: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.borderStrong, alignItems: 'center', justifyContent: 'center' },
  empty: { marginTop: 60, alignItems: 'center', gap: 8, paddingHorizontal: 30 },
  emptyIcon: { width: 96, height: 96, borderRadius: 48, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { marginTop: 6, fontFamily: F.heavy, fontSize: 18, color: C.ink, textAlign: 'center' },
  emptyText: { fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: C.text2, textAlign: 'center' },
  emptyCta: { marginTop: 8, height: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: C.yellow, justifyContent: 'center' },
  emptyCtaText: { fontFamily: F.heavy, fontSize: 15, color: C.onYellow },
  archived: { marginTop: 14, alignSelf: 'center', height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: C.field, flexDirection: 'row', alignItems: 'center', gap: 8 },
  archivedText: { fontFamily: F.bold, fontSize: 14, color: C.text2 },
  err: { position: 'absolute', bottom: TAB_BAR_SPACE + 20, left: 20, right: 20, fontFamily: F.regular, fontSize: 13, color: C.danger, textAlign: 'center' },
}));
