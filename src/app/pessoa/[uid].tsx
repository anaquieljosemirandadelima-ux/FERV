import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthProvider';
import { usePrivateList, useRelations } from '@/components/SocialUI';
import { PersonActions } from '@/components/PersonActions';
import { Icon, type IconName } from '@/components/Icon';
import { Enter } from '@/components/Motion';
import { PressScale } from '@/components/ui';
import { recallPerson } from '@/lib/personCache';
import { removeLike, respond, sendLike, sendRequest, setPrivateItem, watchRelationProfile } from '@/lib/social';
import type { PhotoSlot, PublicProfile } from '@/lib/profile';
import { loadPhoto } from '@/lib/profilePhotos';
import { recordView } from '@/lib/profileViews';
import { loadContactPresence, NO_SEEN, type NearbySeen } from '@/lib/nearbyPresence';
import { seenText } from '@/lib/notificationState';
import { VerifiedBadge } from '@/components/ProfileBadges';
import { friendlyError } from '@/lib/errors';
import { F, useTheme, makeStyles } from '@/theme';

// "Perfil de outra pessoa" igual ao protótipo: foto grande, Conversar / vídeo / curtir, sobre mim, medidas, procura e interesses.
export default function Pessoa() {
  const { C } = useTheme(); const st = useSt();
  const { uid: raw } = useLocalSearchParams<{ uid: string }>(), other = typeof raw === 'string' ? raw : '';
  const me = useAuth().user?.uid ?? '', router = useRouter(), insets = useSafeAreaInsets();
  const cached = recallPerson(other);
  const [profile, setProfile] = useState<PublicProfile | null>(cached?.profile ?? null), [checked, setChecked] = useState(!!cached);
  const [menu, setMenu] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const likes = useRelations('likes', me), requests = useRelations('requests', me), favorites = usePrivateList('favorites', me);
  const lock = useRef(false), self = !!me && me === other, { width } = useWindowDimensions();
  const [gallery, setGallery] = useState<string[]>([]), [page, setPage] = useState(0), [seen, setSeen] = useState<NearbySeen>(cached?.seen ?? NO_SEEN);
  const slots = (profile?.photos ?? []).join(',');
  // Galeria: foto do Google (se houver) + fotos salvas no perfil, lidas sob demanda.
  useEffect(() => {
    let live = true; setGallery([]); setPage(0);
    if (!other || !slots) return;
    void Promise.all(slots.split(',').map((slot) => loadPhoto(other, slot as PhotoSlot).catch(() => null))).then((list) => { if (live) setGallery(list.filter((x): x is string => !!x)); });
    return () => { live = false; };
  }, [other, slots]);
  // Registra a visita (Quem viu seu perfil) uma vez por dia.
  useEffect(() => { if (me && other && !self && profile) void recordView(me, other); }, [me, other, self, !!profile]);
  // Online / visto por último: quem veio do Perto já traz o dado da busca (servidor); contato aceito lê direto
  // (as regras só liberam para contatos). Leitura recusada mantém o que veio da busca.
  useEffect(() => {
    if (!other || self) return; let live = true;
    const load = () => void loadContactPresence(other).then((v) => { if (live && v) setSeen(v); });
    load(); const t = setInterval(load, 60000);
    return () => { live = false; clearInterval(t); };
  }, [other, self]);
  useEffect(() => {
    if (!other) return;
    return watchRelationProfile(other, (p) => { setProfile(p); setChecked(true); }, () => { setProfile(null); setChecked(true); });
  }, [other]);

  const liked = likes.sent.some((x) => x.to === other), fav = favorites.ids.includes(other);
  const sent = requests.sent.find((x) => x.to === other), received = requests.received.find((x) => x.from === other);
  const accepted = [sent, received].find((r) => r?.status === 'accepted');
  const back = () => router.canGoBack() ? router.back() : router.replace('/(tabs)/perto');
  async function act(fn: () => Promise<void>) {
    if (!me || lock.current) return; lock.current = true; setBusy(true); setError('');
    try { await fn(); } catch (e) { setError(friendlyError(e)); } finally { lock.current = false; setBusy(false); }
  }
  function talk() {
    if (accepted) { router.push({ pathname: '/chat/[id]', params: { id: accepted.id } }); return; }
    if (received?.status === 'pending') { void act(() => respond(received.id, 'accepted')); return; }
    if (!sent) void act(() => sendRequest(me, other));
  }
  const talkLabel = accepted ? 'Conversar' : received?.status === 'pending' ? 'Aceitar conversa' : sent?.status === 'pending' ? 'Pedido enviado' : sent?.status === 'declined' ? 'Pedido recusado' : 'Conversar';
  const talkOff = !accepted && !(received?.status === 'pending') && !!sent;

  if (!profile) {
    return <View style={[st.center, { paddingTop: insets.top }]}>{checked ? <><Text style={st.h2}>Perfil indisponível</Text><PressScale onPress={back} label="Voltar" style={st.ghost}><Text style={st.ghostText}>Voltar</Text></PressScale></> : <ActivityIndicator color={C.ink} />}</View>;
  }
  const photos = [...(profile.photoURL ? [profile.photoURL] : []), ...gallery];
  const facts: [IconName, string][] = [];
  if (profile.heightCm) facts.push(['ruler', (profile.heightCm / 100).toFixed(2).replace('.', ',') + ' m']);
  if (profile.weightKg) facts.push(['weight', profile.weightKg + ' kg']);
  if (profile.bodyType) facts.push(['arm', profile.bodyType]);
  facts.push(['cake', profile.age + ' anos']);
  if (profile.gender) facts.push(['male', profile.gender]);
  if (profile.orientation) facts.push(['user', profile.orientation]);
  for (const s of profile.styles) facts.push(['user', s]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <View style={st.hero}>
          {photos.length ? <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={StyleSheet.absoluteFill}
              onMomentumScrollEnd={(e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width)))}>
              {photos.map((uri, i) => <Image key={i} source={{ uri }} style={{ width, height: 360 }} contentFit="cover" contentPosition={{ top: '35%', left: '50%' }} transition={450} accessibilityLabel={'Foto ' + (i + 1) + ' de ' + profile.displayName} />)}
            </ScrollView>
            : <View style={[StyleSheet.absoluteFill, st.noPhoto]}><Icon name="user" size={90} color={C.muted} /></View>}
          <Svg pointerEvents="none" style={st.shadeTop} width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 1 1">
            <Defs><LinearGradient id="a" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#000" stopOpacity={0.35} /><Stop offset="1" stopColor="#000" stopOpacity={0} /></LinearGradient></Defs>
            <Rect x="0" y="0" width="1" height="1" fill="url(#a)" />
          </Svg>
          <Svg pointerEvents="none" style={st.shadeBottom} width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 1 1">
            <Defs><LinearGradient id="b" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#000" stopOpacity={0} /><Stop offset="1" stopColor="#000" stopOpacity={0.72} /></LinearGradient></Defs>
            <Rect x="0" y="0" width="1" height="1" fill="url(#b)" />
          </Svg>
          <View style={[st.topBar, { top: insets.top + 12 }]}>
            <PressScale onPress={back} label="Voltar" style={st.topBtn}><Icon name="back" size={26} color="#FFFFFF" stroke={2.4} /></PressScale>
            <View style={{ flex: 1 }} />
            {self ? null : <>
            <PressScale onPress={() => void act(() => setPrivateItem('favorites', me, other, !fav))} label={fav ? 'Remover dos favoritos' : 'Favoritar'} style={st.starBtn}>
              <Svg width={24} height={24} viewBox="0 0 24 24"><Path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" fill={fav ? C.yellow : 'none'} stroke={fav ? C.yellow : '#FFFFFF'} strokeWidth={2} strokeLinejoin="round" /></Svg>
            </PressScale>
            <PressScale onPress={() => setMenu((v) => !v)} label="Mais opções" style={st.moreBtn}><Dots /></PressScale></>}
          </View>
          <Enter kind="rise" style={st.nameBox}>
            <View style={st.row}>
              {seen.online ? <View style={st.onDot} accessibilityLabel="Online" /> : null}
              <Text style={[st.name, { flexShrink: 1 }]} numberOfLines={1} adjustsFontSizeToFit>{profile.displayName}, {profile.age}</Text>
              {profile.verified ? <VerifiedBadge size={26} /> : null}
            </View>
            {cached?.distance ? <View style={st.row}><Icon name="pin" size={18} color="#FFFFFF" /><Text style={st.distance}>{cached.distance} de você</Text></View> : null}
            {!seen.online && seen.lastSeen ? <Text style={st.seen}>{seenText(seen)}</Text> : null}
          </Enter>
          {photos.length > 1 ? <View style={st.counter} pointerEvents="none"><Icon name="img" size={16} color="#FFFFFF" /><Text style={st.counterText}>{Math.min(page + 1, photos.length)}/{photos.length}</Text></View> : null}
        </View>
        {menu && !self ? <Enter kind="drop" style={st.menu}><PersonActions uid={me} other={other} favorite={fav} onBlocked={back} /></Enter> : null}
        {self ? <Enter kind="up" delay={60} style={st.actions}><PressScale onPress={() => router.push('/editar-perfil')} label="Editar perfil" style={st.talk}><Icon name="edit" size={22} stroke={2.2} color={C.onYellow} /><Text style={st.talkText}>Editar perfil</Text></PressScale></Enter> : <>
        <Enter kind="up" delay={60} style={st.actions}>
          <PressScale onPress={talk} disabled={busy || talkOff} label={talkLabel} style={[st.talk, talkOff ? { backgroundColor: C.field } : null]}>
            {busy ? <ActivityIndicator color={talkOff ? C.ink : C.onYellow} /> : <Icon name="chat" size={24} stroke={2.2} color={talkOff ? C.ink : C.onYellow} />}
            <Text style={[st.talkText, talkOff ? { color: C.ink } : null]}>{talkLabel}</Text>
          </PressScale>
          {accepted ? <PressScale onPress={() => router.push({ pathname: '/chat/[id]', params: { id: accepted.id } })} label="Chamada de vídeo" style={st.video}><Icon name="video" size={26} stroke={2} /></PressScale> : null}
          <PressScale onPress={() => void act(() => liked ? removeLike(me, other) : sendLike(me, other))} label={liked ? 'Descurtir' : 'Curtir'} style={st.like}>
            <Svg width={26} height={26} viewBox="0 0 24 24"><Path d="M12 20s-8-5-8-10.5A4.5 4.5 0 0 1 12 6.7a4.5 4.5 0 0 1 8 2.8C20 15 12 20 12 20z" fill={liked ? C.ink : 'none'} stroke={C.ink} strokeWidth={2} strokeLinejoin="round" /></Svg>
          </PressScale>
        </Enter>
        </>}
        {error ? <Text style={st.err}>{error}</Text> : null}
        {profile.bio ? <Enter kind="rise" delay={100} style={st.pad}><Text style={st.h2}>Sobre mim</Text><Text style={st.bio}>{profile.bio}</Text></Enter> : null}
        <Enter kind="rise" delay={130} style={st.facts}>
          {facts.map(([i, t]) => <View key={i + t} style={st.fact}><Icon name={i} size={18} color={C.text2} /><Text style={st.factText} numberOfLines={1}>{t}</Text></View>)}
        </Enter>
        {profile.lookingFor.length ? <Enter kind="rise" delay={160} style={st.pad}><Text style={st.h3}>Procura</Text><View style={st.wrap}>{profile.lookingFor.map((t) => <View key={t} style={st.look}><Icon name={t === 'Amizade' ? 'users' : 'heart'} size={16} /><Text style={st.lookText}>{t}</Text></View>)}</View></Enter> : null}
        {profile.interests.length ? <Enter kind="rise" delay={190} style={st.pad}><Text style={st.h3}>Interesses</Text><View style={st.wrap}>{profile.interests.map((t) => <View key={t} style={st.tag}><Text style={st.tagText}>{t}</Text></View>)}</View></Enter> : null}
      </ScrollView>
    </View>
  );
}

function Dots() {
  return <Svg width={24} height={24} viewBox="0 0 24 24">{[5, 12, 19].map((y) => <Rect key={y} x={10} y={y - 2} width={4} height={4} rx={2} fill="#FFFFFF" />)}</Svg>;
}

const useSt = makeStyles(({ C }) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: C.bg },
  hero: { height: 360, borderBottomLeftRadius: 30, borderBottomRightRadius: 30, overflow: 'hidden', backgroundColor: '#1F2937' },
  noPhoto: { alignItems: 'center', justifyContent: 'center', backgroundColor: C.border },
  shadeTop: { position: 'absolute', left: 0, right: 0, top: 0, height: 120 },
  shadeBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 170 },
  topBar: { position: 'absolute', left: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 6 },
  topBtn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  starBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(17,24,39,.55)', alignItems: 'center', justifyContent: 'center' },
  moreBtn: { width: 44, height: 52, alignItems: 'center', justifyContent: 'center' },
  nameBox: { position: 'absolute', left: 22, right: 96, bottom: 24, gap: 4 },
  onDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: C.online },
  seen: { fontFamily: F.regular, fontSize: 14, color: '#FFFFFF', opacity: 0.9 },
  counter: { position: 'absolute', right: 16, bottom: 26, height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: 'rgba(17,24,39,.6)', flexDirection: 'row', alignItems: 'center', gap: 8 },
  counterText: { fontFamily: F.bold, fontSize: 16, color: '#FFFFFF' },
  name: { fontFamily: F.heavy, fontSize: 34, letterSpacing: -0.8, color: '#FFFFFF' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  distance: { fontFamily: F.regular, fontSize: 17, color: '#FFFFFF' },
  menu: { marginHorizontal: 16, marginTop: 12, padding: 14, borderRadius: 20, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, shadowColor: C.shadow, shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 16 },
  talk: { flex: 1, height: 56, borderRadius: 28, backgroundColor: C.yellow, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  talkText: { fontFamily: F.bold, fontSize: 19, color: C.onYellow },
  video: { width: 82, height: 56, borderRadius: 28, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
  like: { width: 72, height: 56, borderRadius: 28, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
  err: { marginHorizontal: 20, marginTop: 10, fontFamily: F.regular, fontSize: 13, color: C.danger },
  pad: { paddingHorizontal: 20 },
  h2: { marginTop: 20, marginBottom: 6, fontFamily: F.heavy, fontSize: 19, color: C.ink },
  h3: { marginTop: 18, marginBottom: 8, fontFamily: F.heavy, fontSize: 17, color: C.ink },
  bio: { fontFamily: F.regular, fontSize: 16, lineHeight: 24, color: C.ink2 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingTop: 14 },
  fact: { height: 46, minWidth: '31%', flexGrow: 1, paddingHorizontal: 12, borderRadius: 23, backgroundColor: C.surfaceStone, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  factText: { fontFamily: F.regular, fontSize: 15, color: C.ink },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  look: { height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: C.yellowSoft, flexDirection: 'row', alignItems: 'center', gap: 6 },
  lookText: { fontFamily: F.bold, fontSize: 15, color: C.ink },
  tag: { height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, borderColor: C.border, justifyContent: 'center' },
  tagText: { fontFamily: F.semibold, fontSize: 14, color: C.ink },
  ghost: { height: 48, paddingHorizontal: 20, borderRadius: 24, backgroundColor: C.field, justifyContent: 'center' },
  ghostText: { fontFamily: F.bold, fontSize: 16, color: C.ink },
}));
