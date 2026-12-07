import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { useAuth } from '@/context/AuthProvider';
import { usePrivateList, useRelations } from '@/components/SocialUI';
import { useProfile } from '@/components/ContactRow';
import { PhotoTile } from '@/components/PhotoTile';
import { Icon } from '@/components/Icon';
import { Enter } from '@/components/Motion';
import { PressScale, Screen } from '@/components/ui';
import { TAB_BAR_SPACE } from '@/components/TabBar';
import { mutual, removeLike, sendLike, sendRequest, setPrivateItem } from '@/lib/social';
import { latestFirst, otherParty, visibleRelations } from '@/lib/interactions';
import { rememberPerson } from '@/lib/personCache';
import { friendlyError } from '@/lib/errors';
import { C, F } from '@/theme';

type Tab = 'received' | 'sent' | 'mutual' | 'favorites';

// Curtidas igual ao protótipo: abas "Quem curtiu você" (com contador) e "Suas curtidas", grade 2 colunas e "Deu match!".
export default function Curtidas() {
  const { user, profile: me } = useAuth(), uid = user?.uid ?? '', router = useRouter();
  const [tab, setTab] = useState<Tab>('received'), [error, setError] = useState<string | null>(null), [match, setMatch] = useState<string | null>(null);
  const rel = useRelations('likes', uid), requests = useRelations('requests', uid), favorites = usePrivateList('favorites', uid), blocks = usePrivateList('blocks', uid), lock = useRef(false);
  const { width } = useWindowDimensions(), tileW = Math.floor((Math.min(width, 600) - 40 - 12) / 2);
  const ids = blocks.loading || blocks.error ? [] : latestFirst(visibleRelations(uid, tab === 'received' ? rel.received : tab === 'sent' ? rel.sent : tab === 'mutual' ? mutual(rel.sent, rel.received) : favorites.ids.map((id) => ({ id, from: uid, to: id })), blocks.ids)).map((r) => otherParty(uid, r));
  async function toggle(other: string) {
    if (lock.current || !uid) return; lock.current = true; setError(null);
    const liked = rel.sent.some((x) => x.to === other), likedMe = rel.received.some((x) => x.from === other);
    try { if (liked) await removeLike(uid, other); else { await sendLike(uid, other); if (likedMe) setMatch(other); } } catch (e) { setError(friendlyError(e)); } finally { lock.current = false; }
  }
  const tabs: [Tab, string, number?][] = [['received', 'Quem curtiu você', rel.received.length], ['sent', 'Suas curtidas'], ['mutual', 'Mútuas'], ['favorites', 'Favoritos']];
  const loading = rel.loading || blocks.loading || favorites.loading;
  return (
    <Screen>
      <View style={st.header}>
        <Enter kind="drop"><Icon name="heart" size={28} stroke={2.2} /></Enter>
        <Enter kind="drop" delay={30} style={{ flex: 1 }}><Text style={st.title} accessibilityRole="header">Curtidas</Text></Enter>
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tabs}>
          {tabs.map(([t, label, n], i) => <Enter key={t} kind="rise" delay={i * 30}>
            <PressScale onPress={() => setTab(t)} role="tab" label={label} style={[st.tab, tab === t ? st.tabOn : null]}>
              <Text style={st.tabText}>{label}</Text>
              {n ? <View style={st.count}><Text style={st.countText}>{n > 99 ? '99+' : n}</Text></View> : null}
            </PressScale>
          </Enter>)}
        </ScrollView>
      </View>
      {error || rel.error ? <Text style={st.err}>{error || rel.error}</Text> : null}
      <FlatList key={tab} data={ids} keyExtractor={(id) => id} numColumns={2} columnWrapperStyle={{ gap: 12, paddingHorizontal: 20 }}
        contentContainerStyle={{ gap: 12, paddingTop: 14, paddingBottom: TAB_BAR_SPACE + 40 }}
        renderItem={({ item, index }) => <Enter kind="up" delay={Math.min(index, 10) * 50}><LikeTile uid={item} width={tileW} liked={rel.sent.some((x) => x.to === item)} onLike={() => void toggle(item)}
          onRemove={tab === 'favorites' ? () => void setPrivateItem('favorites', uid, item, false).catch((e) => setError(friendlyError(e))) : rel.sent.some((x) => x.to === item) ? () => void removeLike(uid, item).catch((e) => setError(friendlyError(e))) : undefined}
          onOpen={(p) => { rememberPerson(item, { profile: p }); router.push({ pathname: '/pessoa/[uid]', params: { uid: item } }); }} /></Enter>}
        ListEmptyComponent={loading ? <ActivityIndicator color={C.ink} style={{ marginTop: 40 }} /> : <Enter kind="fade" style={st.empty}>
          <View style={st.emptyIcon}><Icon name="heart" size={40} /></View>
          <Text style={st.emptyTitle}>{tab === 'received' ? 'Ninguém curtiu ainda' : tab === 'favorites' ? 'Nenhum favorito' : tab === 'mutual' ? 'Nenhuma curtida mútua' : 'Você ainda não curtiu ninguém'}</Text>
          <Text style={st.emptyText}>Toque no coração das fotos em Pessoas por perto.</Text>
        </Enter>} />
      <MatchOverlay me={me?.photoURL ?? null} other={match} onClose={() => setMatch(null)} onMessage={(other) => {
        setMatch(null);
        const r = [...requests.sent, ...requests.received].find((x) => (x.to === other || x.from === other) && x.status === 'accepted');
        if (r) router.push({ pathname: '/chat/[id]', params: { id: r.id } });
        else if (!requests.sent.some((x) => x.to === other)) void sendRequest(uid, other).then(() => router.push('/solicitacoes')).catch((e) => setError(friendlyError(e)));
        else router.push('/solicitacoes');
      }} />
    </Screen>
  );
}

function LikeTile({ uid, width, liked, onLike, onOpen, onRemove }: { uid: string; width: number; liked: boolean; onLike: () => void; onRemove?: () => void; onOpen: (p: NonNullable<ReturnType<typeof useProfile>['profile']>) => void }) {
  const { profile, checked } = useProfile(uid);
  if (!profile && checked) return <View style={{ width, height: 228, borderRadius: 20, backgroundColor: C.field, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 12 }}>
    <Icon name="user" size={36} color={C.muted} /><Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.text2, textAlign: 'center' }}>Perfil indisponível</Text>
    {onRemove ? <PressScale onPress={onRemove} label="Remover" style={{ height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: C.bg, justifyContent: 'center' }}><Text style={{ fontFamily: F.bold, fontSize: 13, color: C.ink }}>Remover</Text></PressScale> : null}
  </View>;
  if (!profile) return <View style={{ width, height: 228, borderRadius: 20, backgroundColor: C.field }} />;
  return <PhotoTile big width={width} height={228} name={profile.displayName} photo={profile.photoURL} detail={profile.age + ' anos'} liked={liked} onLike={onLike} onOpen={() => onOpen(profile)} />;
}

function MatchOverlay({ me, other, onClose, onMessage }: { me: string | null; other: string | null; onClose: () => void; onMessage: (other: string) => void }) {
  const { profile } = useProfile(other ?? '');
  return (
    <Modal visible={!!other} transparent animationType="fade" onRequestClose={onClose}>
      <View style={st.match}>
        <View style={st.pair}>
          <Enter kind="up" style={[st.face, { left: 20, transform: [{ rotate: '-6deg' }] }]}>{me ? <Image source={{ uri: me }} style={st.faceImg} /> : <View style={[st.faceImg, st.noFace]}><Icon name="user" size={50} /></View>}</Enter>
          <Enter kind="up" delay={80} style={[st.face, { right: 20, transform: [{ rotate: '6deg' }] }]}>{profile?.photoURL ? <Image source={{ uri: profile.photoURL }} style={st.faceImg} /> : <View style={[st.faceImg, st.noFace]}><Icon name="user" size={50} /></View>}</Enter>
          <Enter kind="pop" delay={350} style={st.heartBig}><Icon name="heart" size={28} stroke={2.6} /></Enter>
        </View>
        <Enter kind="up" delay={450}><Text style={st.matchTitle}>Deu match!</Text></Enter>
        <Enter kind="up" delay={550}><Text style={st.matchText}>Você e {profile?.displayName ?? 'essa pessoa'} se curtiram.</Text></Enter>
        <Enter kind="up" delay={650} style={{ width: '100%', marginTop: 34 }}>
          <PressScale onPress={() => other && onMessage(other)} label="Mandar mensagem" style={st.cta}><Icon name="chat" size={22} stroke={2.2} /><Text style={st.ctaText}>Mandar mensagem</Text></PressScale>
        </Enter>
        <PressScale onPress={onClose} label="Continuar vendo" style={st.skip}><Text style={st.skipText}>Continuar vendo</Text></PressScale>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  header: { paddingTop: 14, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontFamily: F.heavy, fontSize: 28, letterSpacing: -0.7, color: C.ink },
  tabs: { gap: 10, paddingHorizontal: 20, paddingTop: 12 },
  tab: { height: 46, paddingHorizontal: 16, borderRadius: 23, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg, flexDirection: 'row', alignItems: 'center', gap: 8 },
  tabOn: { backgroundColor: C.yellow, borderColor: C.yellow },
  tabText: { fontFamily: F.bold, fontSize: 16, color: C.ink },
  count: { minWidth: 26, height: 26, borderRadius: 13, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  countText: { fontFamily: F.heavy, fontSize: 13, color: '#FFFFFF' },
  err: { marginHorizontal: 20, marginTop: 8, fontFamily: F.regular, fontSize: 13, color: C.danger },
  empty: { marginTop: 50, alignItems: 'center', gap: 8, paddingHorizontal: 30 },
  emptyIcon: { width: 96, height: 96, borderRadius: 48, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { marginTop: 6, fontFamily: F.heavy, fontSize: 18, color: C.ink, textAlign: 'center' },
  emptyText: { fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: C.text2, textAlign: 'center' },
  match: { flex: 1, backgroundColor: 'rgba(11,11,12,.92)', alignItems: 'center', justifyContent: 'center', padding: 30 },
  pair: { width: 300, height: 190 },
  face: { position: 'absolute', top: 20 },
  faceImg: { width: 150, height: 150, borderRadius: 75, borderWidth: 5, borderColor: C.yellow },
  noFace: { backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
  heartBig: { position: 'absolute', left: 120, top: 66, width: 60, height: 60, borderRadius: 30, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center' },
  matchTitle: { marginTop: 26, fontFamily: F.heavy, fontSize: 40, letterSpacing: -1, color: C.yellow, textAlign: 'center' },
  matchText: { marginTop: 8, fontFamily: F.regular, fontSize: 17, color: C.border, textAlign: 'center' },
  cta: { height: 58, borderRadius: 29, backgroundColor: C.yellow, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  ctaText: { fontFamily: F.heavy, fontSize: 18, color: C.ink },
  skip: { marginTop: 10, height: 50, justifyContent: 'center' },
  skipText: { fontFamily: F.bold, fontSize: 16, color: '#FFFFFF' },
});
