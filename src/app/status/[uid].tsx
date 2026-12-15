import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { useAuth } from '@/context/AuthProvider';
import { useRelations } from '@/components/SocialUI';
import { Icon } from '@/components/Icon';
import { PressScale } from '@/components/ui';
import { liveItems, loadStatusItems, removeStatus, setStatusMuted, type StatusItem } from '@/lib/statuses';
import { agoText } from '@/lib/profileViews';
import { reportProfile, sendLike, watchRelationProfile } from '@/lib/social';
import { cardPhoto, type PublicProfile } from '@/lib/profile';
import { serverNow } from '@/lib/serverClock';
import { friendlyError } from '@/lib/errors';
import { F, useTheme, makeStyles } from '@/theme';

const SHOW_MS = 5000;

// Visualizador de status (tela 10 do protótipo): barras de progresso, autor, pausa, menu, responder e curtir.
export default function StatusViewer() {
  const { C } = useTheme(); const st = useSt();
  const params = useLocalSearchParams<{ uid: string; list?: string }>();
  const router = useRouter(), insets = useSafeAreaInsets(), me = useAuth().user?.uid ?? '';
  const people = (typeof params.list === 'string' && params.list ? params.list.split(',') : [String(params.uid ?? '')]).filter(Boolean);
  const [person, setPerson] = useState(Math.max(0, people.indexOf(String(params.uid ?? ''))));
  const owner = people[person] ?? '', self = owner === me;
  const [items, setItems] = useState<StatusItem[] | null>(null), [index, setIndex] = useState(0), [paused, setPaused] = useState(false), [progress, setProgress] = useState(0);
  const [profile, setProfile] = useState<PublicProfile | null>(null), [menu, setMenu] = useState(false), [toast, setToast] = useState(''), [liked, setLiked] = useState(false);
  const requests = useRelations('requests', me);
  const contact = [...requests.sent, ...requests.received].find((r) => r.status === 'accepted' && (r.from === owner || r.to === owner));
  const started = useRef(0), elapsed = useRef(0);

  useEffect(() => { setItems(null); setIndex(0); setLiked(false); if (!owner) return; let live = true;
    void loadStatusItems(owner).then((v) => { if (live) setItems(liveItems(v, serverNow())); }).catch(() => { if (live) setItems([]); });
    const stop = watchRelationProfile(owner, setProfile, () => setProfile(null));
    return () => { live = false; stop(); }; }, [owner]);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/conversas'));
  function next() {
    if (items && index < items.length - 1) { setIndex(index + 1); return; }
    if (person < people.length - 1) { setPerson(person + 1); return; }
    close();
  }
  function prev() { if (index > 0) setIndex(index - 1); else if (person > 0) setPerson(person - 1); }
  // Avança sozinho a cada 5 s; pausar congela o tempo.
  useEffect(() => { elapsed.current = 0; setProgress(0); }, [index, owner]);
  useEffect(() => {
    if (!items?.length || paused || menu) return;
    started.current = Date.now() - elapsed.current;
    const t = setInterval(() => { const e = Date.now() - started.current; elapsed.current = e; setProgress(Math.min(1, e / SHOW_MS)); if (e >= SHOW_MS) { clearInterval(t); next(); } }, 80);
    return () => clearInterval(t);
  }, [items, index, paused, menu]);
  useEffect(() => { if (items && !items.length) { const t = setTimeout(next, 1200); return () => clearTimeout(t); } }, [items]);
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2300); };
  async function run(fn: () => Promise<unknown>, ok: string) { setMenu(false); try { await fn(); flash(ok); } catch (e) { flash(friendlyError(e)); } }

  const item = items?.[index];
  const name = profile?.displayName ?? (self ? 'Você' : '');
  return (
    <View style={st.root}>
      <StatusBar style="light" />
      {!items ? <ActivityIndicator color="#FFFFFF" style={{ flex: 1 }} /> : !item ? <View style={st.center}><Text style={st.textItem}>Nenhum status ativo.</Text></View>
        : item.kind === 'image' && item.image ? <Image source={{ uri: item.image }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={'Status de ' + name} />
          : <View style={[StyleSheet.absoluteFill, st.center, { backgroundColor: item.color }]}><Text style={[st.textItem, item.color === '#FACC15' ? { color: C.onYellow } : null]}>{item.text}</Text></View>}
      {item?.kind === 'image' && item.text ? <Text style={[st.caption, { bottom: insets.bottom + 120 }]}>{item.text}</Text> : null}
      <Pressable style={[st.tap, { left: 0 }]} onPress={prev} accessibilityLabel="Anterior" />
      <Pressable style={[st.tap, { right: 0 }]} onPress={next} accessibilityLabel="Próximo" />
      <View style={[st.top, { paddingTop: insets.top + 8 }]}>
        <View style={st.bars}>{(items ?? []).map((x, i) => <View key={x.slot} style={st.barBg}><View style={[st.barFill, { width: `${(i < index ? 1 : i === index ? progress : 0) * 100}%` }]} /></View>)}</View>
        <View style={st.head}>
          <PressScale onPress={() => !self && router.push({ pathname: '/pessoa/[uid]', params: { uid: owner } })} label={'Perfil de ' + name} style={st.who}>
            {profile && cardPhoto(profile) ? <Image source={{ uri: cardPhoto(profile)! }} style={st.avatar} /> : <View style={st.avatar} />}
            <View><Text style={st.name}>{name}</Text>{item ? <Text style={st.ago}>{agoText(item.createdAt, serverNow())}</Text> : null}</View>
          </PressScale>
          <PressScale onPress={() => setPaused((v) => !v)} label={paused ? 'Continuar' : 'Pausar'} style={st.btn}>
            {paused ? <Icon name="play" size={22} color="#FFFFFF" /> : <Svg width={22} height={22} viewBox="0 0 24 24"><Rect x={6} y={5} width={4} height={14} rx={1} fill="#FFFFFF" /><Rect x={14} y={5} width={4} height={14} rx={1} fill="#FFFFFF" /></Svg>}
          </PressScale>
          <PressScale onPress={() => setMenu((v) => !v)} label="Mais opções" style={st.btn}><Svg width={22} height={22} viewBox="0 0 24 24">{[5, 12, 19].map((y) => <Rect key={y} x={10} y={y - 2} width={4} height={4} rx={2} fill="#FFFFFF" />)}</Svg></PressScale>
          <PressScale onPress={close} label="Fechar" style={st.btn}><Icon name="x" size={26} color="#FFFFFF" stroke={2.6} /></PressScale>
        </View>
        {menu ? <View style={st.menu}>
          {self ? <MenuRow label="Apagar este status" danger onPress={() => item && void run(async () => { await removeStatus(me, item.slot); setItems((x) => x?.filter((y) => y.slot !== item.slot) ?? x); setIndex(0); }, 'Status apagado')} />
            : <>
              <MenuRow label="Ver perfil" onPress={() => { setMenu(false); router.push({ pathname: '/pessoa/[uid]', params: { uid: owner } }); }} />
              <MenuRow label="Silenciar status" onPress={() => void run(() => setStatusMuted(me, owner, true), 'Status silenciados')} />
              <MenuRow label="Denunciar" danger onPress={() => void run(() => reportProfile(me, owner, 'other'), 'Denúncia enviada. Vamos analisar.')} />
            </>}
        </View> : null}
      </View>
      <View style={[st.bottom, { paddingBottom: insets.bottom + 12 }]}>
        {people.length > 1 ? <View style={st.dots}>{people.map((p, i) => <View key={p} style={[st.dot, i === person ? st.dotOn : null]} />)}</View> : null}
        {!self ? <View style={st.replyRow}>
          <PressScale onPress={() => contact ? router.push({ pathname: '/chat/[id]', params: { id: contact.id } }) : flash('Conversa indisponível.')} label={'Responder a ' + name} style={st.reply}><Text style={st.replyText} numberOfLines={1}>Responder a {name}…</Text></PressScale>
          <PressScale onPress={() => { if (liked) return; setLiked(true); void sendLike(me, owner).catch((e) => { setLiked(false); flash(friendlyError(e)); }); }} label="Curtir" style={st.like}>
            <Svg width={26} height={26} viewBox="0 0 24 24"><Path d="M12 20s-8-5-8-10.5A4.5 4.5 0 0 1 12 6.7a4.5 4.5 0 0 1 8 2.8C20 15 12 20 12 20z" fill={liked ? C.yellow : 'none'} stroke={liked ? C.yellow : '#FFFFFF'} strokeWidth={2} strokeLinejoin="round" /></Svg>
          </PressScale>
        </View> : null}
      </View>
      {toast ? <View style={[st.toast, { bottom: insets.bottom + 90 }]}><Text style={st.toastText}>{toast}</Text></View> : null}
    </View>
  );
}

function MenuRow({ label, danger, onPress }: { label: string; danger?: boolean; onPress: () => void }) {
  const { C } = useTheme();
  const st = useSt();
  return <PressScale onPress={onPress} label={label} style={st.menuRow}><Text style={[st.menuText, danger ? { color: C.danger } : null]}>{label}</Text></PressScale>;
}

const useSt = makeStyles(({ C }) => ({
  root: { flex: 1, backgroundColor: '#000000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  textItem: { fontFamily: F.heavy, fontSize: 28, lineHeight: 36, color: '#FFFFFF', textAlign: 'center' },
  caption: { position: 'absolute', left: 20, right: 20, fontFamily: F.semibold, fontSize: 17, color: '#FFFFFF', textAlign: 'center' },
  tap: { position: 'absolute', top: 120, bottom: 140, width: '40%' },
  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: 12, gap: 10 },
  bars: { flexDirection: 'row', gap: 4 },
  barBg: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,.35)', overflow: 'hidden' },
  barFill: { height: 3, backgroundColor: '#FFFFFF' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 42, height: 42, borderRadius: 21, borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: '#374151' },
  name: { fontFamily: F.heavy, fontSize: 16, color: '#FFFFFF' },
  ago: { fontFamily: F.regular, fontSize: 13, color: '#FFFFFF' },
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  menu: { alignSelf: 'flex-end', minWidth: 210, borderRadius: 18, backgroundColor: C.surface, padding: 6 },
  menuRow: { height: 46, paddingHorizontal: 12, justifyContent: 'center' },
  menuText: { fontFamily: F.semibold, fontSize: 16, color: C.ink },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 12, gap: 14 },
  dots: { flexDirection: 'row', alignSelf: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.5)' },
  dotOn: { width: 18, backgroundColor: C.yellow },
  replyRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reply: { flex: 1, height: 50, borderRadius: 25, borderWidth: 1, borderColor: 'rgba(255,255,255,.6)', paddingHorizontal: 20, justifyContent: 'center' },
  replyText: { fontFamily: F.regular, fontSize: 16, color: 'rgba(255,255,255,.75)' },
  like: { width: 50, height: 50, borderRadius: 25, backgroundColor: 'rgba(255,255,255,.18)', alignItems: 'center', justifyContent: 'center' },
  toast: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, backgroundColor: 'rgba(17,24,39,.9)' },
  toastText: { fontFamily: F.semibold, fontSize: 14, color: '#FFFFFF' },
}));
