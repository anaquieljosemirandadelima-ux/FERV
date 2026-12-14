import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useAuth } from '@/context/AuthProvider';
import { useDiscovery } from '@/context/DiscoveryProvider';
import { usePrivateList, useRelations } from '@/components/SocialUI';
import { Icon, type IconName } from '@/components/Icon';
import { Enter } from '@/components/Motion';
import { FiltersModal, DEFAULT_RADIUS } from '@/components/FiltersModal';
import { PressScale, Screen } from '@/components/ui';
import { useTabBarSpace } from '@/components/TabBar';
import { distanceText, findNearby, removeLike, sendLike, type Nearby } from '@/lib/social';
import { DEFAULT_FILTERS, filterNearby, type NearbyFilters } from '@/lib/discovery';
import { rememberPerson } from '@/lib/personCache';
import { friendlyError } from '@/lib/errors';
import { C, F } from '@/theme';
import { sizedPhoto } from '@/lib/photoSize';

type ChipId = 'all' | 'fav' | 'liked';
// Cache em memória por conta+lugar+raio, e uma única consulta em andamento por chave (toques rápidos não duplicam).
const NEARBY_FRESH = 3 * 60 * 1000;
const nearbyCache = new Map<string, { rows: Nearby[]; at: number }>(), inFlight = new Map<string, Promise<Nearby[]>>();
function nearbyOnce(key: string, run: () => Promise<Nearby[]>) {
  const old = inFlight.get(key); if (old) return old;
  const job = run().finally(() => inFlight.delete(key)); inFlight.set(key, job); return job;
}
const CHIPS: { id: ChipId; label: string; icon?: IconName }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'fav', label: 'Favoritos', icon: 'star' },
  { id: 'liked', label: 'Curtidos', icon: 'heart' },
];

// "Pessoas por perto" igual ao protótipo: grade de fotos, chips e localização automática (sem botões de ativar/atualizar).
export default function Perto() {
  const tabSpace = useTabBarSpace();
  const { user, profile } = useAuth(), uid = user?.uid ?? '';
  const router = useRouter();
  const discovery = useDiscovery(), { hash } = discovery;
  const [radius, setRadius] = useState<number>(DEFAULT_RADIUS), [filters, setFilters] = useState<NearbyFilters>(DEFAULT_FILTERS), [showFilters, setShowFilters] = useState(false);
  const [rows, setRows] = useState<Nearby[]>([]), [error, setError] = useState<string | null>(null), [loading, setLoading] = useState(false), [rev, refresh] = useState(0), [chip, setChip] = useState<ChipId>('all');
  const likes = useRelations('likes', uid), favorites = usePrivateList('favorites', uid), blocks = usePrivateList('blocks', uid);
  const lock = useRef(false), queryKey = useRef(''), lastRev = useRef(0);
  const { width } = useWindowDimensions();
  const tileW = Math.floor((Math.min(width, 600) - 40 - 20) / 3);

  useFocusEffect(useCallback(() => { discovery.autoStart(); }, [discovery.autoStart]));
  useEffect(() => {
    let active = true; setError(null);
    if (!uid || !hash || !profile?.visible) { setRows([]); setLoading(false); return; }
    // Troca de raio ou de lugar invalida o resultado anterior; atualizar a mesma busca mantém a grade.
    const key = uid + '|' + hash + '|' + radius, force = rev !== lastRev.current; lastRev.current = rev;
    const cached = nearbyCache.get(key);
    if (queryKey.current !== key) { queryKey.current = key; setRows(cached?.rows ?? []); }
    // Resultado recente da mesma busca: mostra na hora, sem gastar consulta do servidor.
    if (cached && !force && Date.now() - cached.at < NEARBY_FRESH) { setRows(cached.rows); setLoading(false); return; }
    setLoading(true);
    void nearbyOnce(key, () => findNearby(uid, hash, radius)).then((v) => { nearbyCache.set(key, { rows: v, at: Date.now() }); if (active) setRows(v); })
      .catch((e) => { if (active) { if (!cached) setRows([]); setError(friendlyError(e) + (cached ? ' Mostrando o último resultado.' : '')); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [uid, hash, radius, rev, discovery.revision, profile?.visible]);

  async function toggleLike(other: string, liked: boolean) {
    if (!uid || lock.current) return; lock.current = true; setError(null);
    try { await (liked ? removeLike(uid, other) : sendLike(uid, other)); } catch (e) { setError(friendlyError(e)); } finally { lock.current = false; }
  }

  const all = hash && profile?.visible && !blocks.loading && !blocks.error ? filterNearby(rows, filters, blocks.ids) : [];
  const likedIds = new Set(likes.sent.map((x) => x.to));
  const people = all.filter((r) => chip === 'all' || (chip === 'fav' ? favorites.ids.includes(r.uid) : likedIds.has(r.uid)));
  const busy = loading || discovery.loading || discovery.busy || blocks.loading;
  const err = discovery.error || error || likes.error || favorites.error || blocks.error;
  const subtitle = (discovery.place ?? 'Sua região') + ' · até ' + radius + ' km';

  const header = (
    <View>
      <View style={st.header}>
        <Enter kind="drop"><PinSolid /></Enter>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Enter kind="drop" delay={30}><Text style={st.title} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>Pessoas por perto</Text></Enter>
          <Enter kind="drop" delay={60}>
            <PressScale onPress={() => setShowFilters(true)} label="Mudar distância" style={st.sub}>
              <Text style={st.subText} numberOfLines={1}>{hash ? subtitle : 'Localização desligada'}</Text>
              <Icon name="chev" size={16} color={C.text2} stroke={2.4} />
            </PressScale>
          </Enter>
        </View>
        <Enter kind="drop" delay={90}>
          <PressScale onPress={() => setShowFilters(true)} label="Filtros" style={st.filterBtn}><Icon name="filter" size={22} stroke={2.2} /></PressScale>
        </Enter>
      </View>
      <FlatList horizontal data={CHIPS} keyExtractor={(c) => c.id} showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips}
        renderItem={({ item: c, index }) => {
          const on = chip === c.id;
          return (
            <Enter kind="rise" delay={index * 30}>
              <PressScale onPress={() => setChip(c.id)} label={c.label} style={[st.chip, on ? st.chipOn : null]}>
                {c.icon ? <Icon name={c.icon} size={17} stroke={2} /> : null}
                <Text style={[st.chipText, on ? { fontFamily: F.bold } : null]}>{c.label}</Text>
              </PressScale>
            </Enter>
          );
        }} />
      {err ? <Text style={st.err} accessibilityLiveRegion="polite">{err}</Text> : null}
    </View>
  );

  let empty: React.ReactNode = null;
  if (!profile?.visible) empty = <EmptyState title="Seu perfil está oculto" text="Ative “Aparecer em Pessoas por perto” no seu perfil para ver e ser visto." cta="Abrir perfil" onPress={() => router.navigate('/(tabs)/perfil')} />;
  else if (!hash && !discovery.loading) empty = discovery.pendingHide ? (discovery.error && !discovery.busy ? <EmptyState title="Não foi possível desativar" text={discovery.error} cta="Tentar de novo" onPress={discovery.retry} /> : <ActivityIndicator color={C.ink} style={{ marginTop: 40 }} />)
    : <EmptyState title="Ative sua localização" text={'Sem ela, a aba Perto não mostra ninguém.\nOs outros veem só a sua distância aproximada.'} cta={discovery.busy ? 'Ativando…' : 'Ativar localização'} onPress={() => void discovery.locate()}
      secondary={discovery.error && Platform.OS !== 'web' ? 'Abrir configurações' : undefined} onSecondary={discovery.settings} />;
  else if (busy && !rows.length) empty = <ActivityIndicator color={C.ink} style={{ marginTop: 40 }} />;
  else if (!people.length) empty = <EmptyState title="Ninguém por aqui ainda" text="Tente outro filtro ou aumente a distância." cta="Ajustar filtros" onPress={() => setShowFilters(true)} />;

  return (
    <Screen>
      <FlatList
        data={people}
        keyExtractor={(r) => r.uid}
        numColumns={3}
        ListHeaderComponent={header}
        ListEmptyComponent={<View>{empty}</View>}
        columnWrapperStyle={{ gap: 10, paddingHorizontal: 20 }}
        contentContainerStyle={{ gap: 10, paddingBottom: tabSpace + 40 }}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => { discovery.autoStart(); refresh((v) => v + 1); }} tintColor={C.ink} colors={[C.ink]} />}
        renderItem={({ item, index }) => {
          const liked = likedIds.has(item.uid), distance = distanceText(item);
          return (
            <Enter kind="up" delay={Math.min(index, 12) * 40}>
              <Tile width={tileW} name={item.profile.displayName} photo={item.profile.photoURL} distance={distance} liked={liked} fav={favorites.ids.includes(item.uid)}
                onOpen={() => { rememberPerson(item.uid, { profile: item.profile, distance }); router.push({ pathname: '/pessoa/[uid]', params: { uid: item.uid } }); }}
                onLike={() => void toggleLike(item.uid, liked)} />
            </Enter>
          );
        }}
      />
      <FiltersModal open={showFilters} filters={filters} radius={radius} onClose={() => setShowFilters(false)}
        onApply={(f, r) => { setFilters(f); setRadius(r); setShowFilters(false); }} />
    </Screen>
  );
}

function Tile({ width, name, photo, distance, liked, fav, onOpen, onLike }: { width: number; name: string; photo: string | null; distance: string; liked: boolean; fav: boolean; onOpen: () => void; onLike: () => void }) {
  return (
    <PressScale onPress={onOpen} label={'Ver perfil de ' + name} style={[st.tile, { width }]}>
      {photo ? <Image source={{ uri: sizedPhoto(photo) ?? photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={450} accessible={false} />
        : <View style={[StyleSheet.absoluteFill, st.noPhoto]}><Icon name="user" size={40} color={C.muted} /></View>}
      <Svg style={st.shade} width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 1 1">
        <Defs><LinearGradient id="t" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#000" stopOpacity={0} /><Stop offset="1" stopColor="#000" stopOpacity={0.72} /></LinearGradient></Defs>
        <Rect x="0" y="0" width="1" height="1" fill="url(#t)" />
      </Svg>
      {fav ? <View style={st.favTag}><Icon name="star" size={14} stroke={2.4} /></View> : null}
      <View style={st.info} pointerEvents="none">
        <Text style={st.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{name}</Text>
        <View style={st.distRow}><Icon name="pin" size={14} color="#FFFFFF" stroke={2.2} /><Text style={st.dist} numberOfLines={1}>{distance}</Text></View>
      </View>
      <PressScale onPress={onLike} label={(liked ? 'Descurtir ' : 'Curtir ') + name} style={[st.heart, { backgroundColor: liked ? C.yellow : 'rgba(255,255,255,.85)' }]}>
        <HeartIcon filled={liked} />
      </PressScale>
    </PressScale>
  );
}

function HeartIcon({ filled }: { filled: boolean }) {
  return <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="M12 20s-8-5-8-10.5A4.5 4.5 0 0 1 12 6.7a4.5 4.5 0 0 1 8 2.8C20 15 12 20 12 20z" fill={filled ? C.ink : 'none'} stroke={C.ink} strokeWidth={2.2} strokeLinejoin="round" /></Svg>;
}

function PinSolid() {
  return <Svg width={30} height={30} viewBox="0 0 24 24"><Path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" fill={C.yellow} /><Circle cx={12} cy={10} r={2.6} fill="#FFFFFF" /></Svg>;
}

function EmptyState({ title, text, cta, onPress, secondary, onSecondary }: { title: string; text: string; cta: string; onPress: () => void; secondary?: string; onSecondary?: () => void }) {
  return (
    <Enter kind="fade" style={st.empty}>
      <View style={st.emptyIcon}><PinSolid /></View>
      <Text style={st.emptyTitle}>{title}</Text>
      <Text style={st.emptyText}>{text}</Text>
      <PressScale onPress={onPress} label={cta} style={st.emptyCta}><Text style={st.emptyCtaText}>{cta}</Text></PressScale>
      {secondary && onSecondary ? <PressScale onPress={onSecondary} label={secondary} style={{ height: 40, justifyContent: 'center' }}><Text style={[st.emptyText, { fontFamily: F.bold }]}>{secondary}</Text></PressScale> : null}
    </Enter>
  );
}

const st = StyleSheet.create({
  header: { paddingTop: 14, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontFamily: F.heavy, fontSize: 28, letterSpacing: -0.7, color: C.ink },
  sub: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 26, alignSelf: 'flex-start' },
  subText: { fontFamily: F.regular, fontSize: 15, color: C.text2, flexShrink: 1 },
  filterBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
  chips: { gap: 8, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12 },
  chip: { height: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg, flexDirection: 'row', alignItems: 'center', gap: 7 },
  chipOn: { backgroundColor: C.yellow, borderColor: C.yellow },
  chipText: { fontFamily: F.medium, fontSize: 16, color: C.ink },
  err: { marginHorizontal: 20, marginBottom: 8, fontFamily: F.regular, fontSize: 13, color: C.danger },
  tile: { height: 190, borderRadius: 18, overflow: 'hidden', backgroundColor: C.border },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 96 },
  favTag: { position: 'absolute', top: 8, left: 8, width: 26, height: 26, borderRadius: 13, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center' },
  info: { position: 'absolute', left: 10, right: 8, bottom: 10, gap: 2 },
  name: { fontFamily: F.heavy, fontSize: 19, letterSpacing: -0.3, color: '#FFFFFF' },
  distRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dist: { fontFamily: F.regular, fontSize: 15, color: '#FFFFFF', flexShrink: 1 },
  // Canto de cima, como o ponto do HTML: nome e distância ficam com a largura toda do card.
  heart: { position: 'absolute', right: 6, top: 6, width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  empty: { marginTop: 50, alignItems: 'center', gap: 8, paddingHorizontal: 28 },
  emptyIcon: { width: 96, height: 96, borderRadius: 48, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { marginTop: 6, fontFamily: F.heavy, fontSize: 18, color: C.ink, textAlign: 'center' },
  emptyText: { fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: C.text2, textAlign: 'center' },
  emptyCta: { marginTop: 8, height: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: C.yellow, justifyContent: 'center' },
  emptyCtaText: { fontFamily: F.heavy, fontSize: 15, color: C.ink },
});
