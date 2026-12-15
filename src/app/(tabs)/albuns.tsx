import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { chatV3Enabled } from '@/lib/chatV3Enabled';
import { useAuth } from '@/context/AuthProvider';
import { useRelations } from '@/components/SocialUI';
import { Avatar, useProfile } from '@/components/ContactRow';
import { Icon } from '@/components/Icon';
import { Enter } from '@/components/Motion';
import { GhostButton, PressScale, PrimaryButton, Screen, Sheet } from '@/components/ui';
import { TAB_BAR_SPACE, useTabBarSpace } from '@/components/TabBar';
import { ALBUM_DAYS, archiveAlbum, createAlbum, fetchAlbumCounts, grantAlbum, itemsLabel, renameAlbum, revokeAlbum, watchAlbums, watchShares, watchSharedAlbum, type Album, type AlbumShare } from '@/lib/albums';
import { friendlyError } from '@/lib/errors';
import { F, useTheme, makeStyles } from '@/theme';

// Álbuns igual ao protótipo: "Novo" no topo, abas Meus / Comigo, grade de capas com cadeado e cartão "Novo álbum".
export default function Albuns() {
  const { C, T } = useTheme(); const st = useSt();
  const tabSpace = useTabBarSpace();
  const uid = useAuth().user?.uid ?? '', router = useRouter();
  const [albums, setAlbums] = useState<Album[]>([]), [outgoing, setOutgoing] = useState<AlbumShare[]>([]), [incoming, setIncoming] = useState<AlbumShare[]>([]);
  const [tab, setTab] = useState<'mine' | 'shared'>('mine'), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true);
  const [naming, setNaming] = useState<{ id: string | null; title: string } | null>(null), [manage, setManage] = useState<Album | null>(null), [viewer, setViewer] = useState<string | null>(null), [days, setDays] = useState<number>(7), [confirm, setConfirm] = useState(false);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const contacts = useRelations('requests', uid);
  const others = [...new Set([...contacts.sent, ...contacts.received].filter((x) => x.status === 'accepted').map((x) => (x.from === uid ? x.to : x.from)))];
  const { width } = useWindowDimensions(), card = Math.floor((Math.min(width, 600) - 40 - 12) / 2);
  useEffect(() => {
    let active = true; setAlbums([]); setOutgoing([]); setIncoming([]); setError(null); setLoading(true);
    if (!uid) { setLoading(false); return; }
    let pending = 3; const seen = [false, false, false];
    const done = (i: number) => { if (active && !seen[i]) { seen[i] = true; if (--pending <= 0) setLoading(false); } };
    const fail = (e: Error) => { if (active) { setError(friendlyError(e)); setLoading(false); } };
    const a = watchAlbums(uid, (v) => { if (active) { setAlbums(v); done(0); } }, fail);
    const b = watchShares(uid, 'owner', (v) => { if (active) { setOutgoing(v); done(1); } }, fail);
    const c = watchShares(uid, 'viewer', (v) => { if (active) { setIncoming(v); done(2); } }, fail);
    return () => { active = false; a(); b(); c(); };
  }, [uid]);
  // Contagem de itens vem do servidor (só números); atualiza ao voltar para a aba e quando a lista muda.
  const albumKey = albums.map((a) => a.id).join(',');
  useFocusEffect(useCallback(() => { let live = true; if (!uid || !albumKey) { setCounts(null); return; } void fetchAlbumCounts().then((c) => { if (live) setCounts(c); }); return () => { live = false; }; }, [uid, albumKey]));
  async function act(fn: () => Promise<unknown>) { if (busy || !uid) return; setBusy(true); setError(null); try { await fn(); } catch (e) { setError(friendlyError(e)); } finally { setBusy(false); } }
  const live = incoming.filter((s) => s.expiresAt.toMillis() > Date.now());
  const openAlbum = (id: string) => { if (chatV3Enabled) router.push({ pathname: '/album/[id]', params: { id } }); };
  return (
    <Screen>
      <View style={st.header}>
        <Enter kind="drop"><Icon name="albums" size={28} stroke={2.2} /></Enter>
        <Enter kind="drop" delay={30} style={{ flex: 1 }}><Text style={st.title} accessibilityRole="header">Álbuns</Text></Enter>
        <Enter kind="drop" delay={60}><PressScale onPress={() => setNaming({ id: null, title: '' })} label="Novo álbum" style={st.newBtn}><Icon name="plus" size={20} stroke={2.6} color={C.onYellow} /><Text style={st.newText}>Novo</Text></PressScale></Enter>
      </View>
      <View style={st.seg}>
        {(['mine', 'shared'] as const).map((t) => <PressScale key={t} onPress={() => setTab(t)} role="tab" label={t === 'mine' ? 'Meus' : 'Comigo'} style={[st.segBtn, tab === t ? st.segOn : null]}><Text style={[st.segText, tab === t ? { fontFamily: F.heavy } : null]}>{t === 'mine' ? 'Meus (' + albums.length + ')' : 'Comigo (' + live.length + ')'}</Text></PressScale>)}
      </View>
      {error || contacts.error ? <Text style={st.err}>{error || contacts.error}</Text> : null}
      <ScrollView contentContainerStyle={[st.body, { paddingBottom: tabSpace + 40 }]}>
        {loading ? <ActivityIndicator color={C.ink} /> : null}
        <View style={st.grid}>
          {tab === 'mine' ? <>
            {albums.map((a, i) => {
              const n = outgoing.filter((s) => s.albumId === a.id && s.expiresAt.toMillis() > Date.now()).length;
              return <Enter key={a.id} kind="up" delay={i * 50}>
                <PressScale onPress={() => openAlbum(a.id)} label={'Abrir ' + a.title} style={{ width: card }}>
                  <View style={[st.cover, { width: card, height: card * 1.05 }]}>
                    <View style={st.lockTag}><Icon name="lock" size={13} color="#FFFFFF" stroke={2.4} /><Text style={st.lockText}>{n ? n : 'Privado'}</Text></View>
                    <Icon name="albums" size={40} color={C.borderStrong} />
                    <PressScale onPress={() => { setManage(a); setViewer(null); setConfirm(false); }} label={'Opções de ' + a.title} style={st.more}><Icon name="edit" size={16} stroke={2.2} color={C.onYellow} /></PressScale>
                  </View>
                  <Text style={st.albumTitle} numberOfLines={1}>{a.title}</Text>
                  <Text style={st.albumMeta}>{counts && counts[a.id] !== undefined ? itemsLabel(counts[a.id]) : n ? n + (n === 1 ? ' pessoa vê' : ' pessoas veem') : 'Só você'}</Text>
                </PressScale>
              </Enter>;
            })}
            <Enter kind="up" delay={albums.length * 50}>
              <PressScale onPress={() => setNaming({ id: null, title: '' })} label="Novo álbum" style={[st.cover, st.dashed, { width: card, height: card * 1.05 }]}>
                <Icon name="plus" size={28} stroke={2.4} /><Text style={st.newCard}>Novo álbum</Text>
              </PressScale>
            </Enter>
          </> : live.map((s, i) => <Enter key={s.id} kind="up" delay={i * 50}><SharedCard share={s} width={card} onOpen={() => openAlbum(s.albumId)} /></Enter>)}
        </View>
        {tab === 'shared' && !loading && !live.length ? <Text style={st.foot}>Quando alguém liberar um álbum para você, ele aparece aqui.</Text> : null}
        <Text style={st.foot}>Cada álbum tem a própria lista de quem vê. Você escolhe por quanto tempo o acesso fica liberado.{chatV3Enabled ? '' : ' O servidor de mídia ainda não foi liberado.'}</Text>
      </ScrollView>

      <Sheet open={!!naming} onClose={() => setNaming(null)} title={naming?.id ? 'Renomear álbum' : 'Novo álbum'}>
        <TextInput value={naming?.title ?? ''} onChangeText={(t) => setNaming((x) => (x ? { ...x, title: t } : x))} maxLength={60} placeholder="Ex.: Praia, Treino, Noite" placeholderTextColor={C.muted} style={st.input} autoFocus accessibilityLabel="Nome do álbum" />
        <PrimaryButton title={naming?.id ? 'Salvar nome' : 'Criar álbum'} disabled={!naming?.title.trim()} loading={busy} onPress={() => void act(async () => { if (!naming) return; if (naming.id) await renameAlbum(naming.id, naming.title); else await createAlbum(uid, naming.title); setNaming(null); })} />
      </Sheet>

      <Sheet open={!!manage} onClose={() => setManage(null)} title={manage?.title}>
        <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><GhostButton title="Renomear" onPress={() => { if (manage) setNaming({ id: manage.id, title: manage.title }); setManage(null); }} /></View>
            <View style={{ flex: 1 }}><GhostButton danger title="Arquivar" onPress={() => setConfirm(true)} /></View>
          </View>
          {confirm ? <><Text style={T.small}>Arquivar desativa todos os acessos a este álbum e não dá para desfazer.</Text><PrimaryButton title="Confirmar arquivamento" loading={busy} onPress={() => void act(async () => { if (manage) await archiveAlbum(manage.id); setManage(null); })} /></> : null}
          <Text style={st.section}>Liberar para</Text>
          {!others.length ? <Text style={T.small}>Você ainda não tem conversas aceitas.</Text> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            {others.map((id) => <Contact key={id} uid={id} on={viewer === id} onPress={() => setViewer(id)} />)}
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: 8 }}>{ALBUM_DAYS.map((d) => <PressScale key={d} onPress={() => setDays(d)} label={d + ' dias'} style={[st.pill, days === d ? st.pillOn : null]}><Text style={[st.pillText, days === d ? { color: C.onYellow } : null]}>{d === 1 ? '24 horas' : d + ' dias'}</Text></PressScale>)}</View>
          <PrimaryButton title="Liberar acesso" disabled={!viewer} loading={busy} onPress={() => { if (viewer && manage) void act(() => grantAlbum(uid, manage.id, viewer, days)); }} />
          {manage && outgoing.some((s) => s.albumId === manage.id) ? <Text style={st.section}>Quem vê</Text> : null}
          {outgoing.filter((s) => s.albumId === manage?.id).map((s) => <Viewer key={s.id} share={s} onRevoke={() => void act(() => revokeAlbum(s.id))} />)}
        </ScrollView>
      </Sheet>
    </Screen>
  );
}

function SharedCard({ share, width, onOpen }: { share: AlbumShare; width: number; onOpen: () => void }) {
  const st = useSt();
  const [album, setAlbum] = useState<Album | null>(null), { profile } = useProfile(share.owner);
  useEffect(() => { setAlbum(null); const left = share.expiresAt.toMillis() - Date.now(); if (left <= 0) return; const stop = watchSharedAlbum(share.albumId, setAlbum, () => setAlbum(null)); const t = setTimeout(() => { setAlbum(null); stop(); }, Math.min(left, 2147483647)); return () => { clearTimeout(t); stop(); }; }, [share.albumId, share.expiresAt]);
  if (!album) return null;
  return (
    <PressScale onPress={onOpen} label={'Abrir ' + album.title} style={{ width }}>
      <View style={[st.cover, { width, height: width * 1.05 }]}>
        <View style={st.lockTag}><Icon name="lock" size={13} color="#FFFFFF" stroke={2.4} /><Text style={st.lockText}>Privado</Text></View>
        <Avatar uri={profile?.photoURL} size={64} ring />
      </View>
      <Text style={st.albumTitle} numberOfLines={1}>{album.title}</Text>
      <Text style={st.albumMeta} numberOfLines={1}>{profile?.displayName ?? ''} · até {share.expiresAt.toDate().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</Text>
    </PressScale>
  );
}

function Contact({ uid, on, onPress }: { uid: string; on: boolean; onPress: () => void }) {
  const { C } = useTheme(); const st = useSt();
  const { profile } = useProfile(uid);
  return <PressScale onPress={onPress} label={profile?.displayName ?? 'Contato'} style={{ alignItems: 'center', gap: 6, width: 70, opacity: on ? 1 : 0.75 }}><Avatar uri={profile?.photoURL} size={60} ring={on} /><Text style={[st.albumMeta, on ? { fontFamily: F.bold, color: C.ink } : null]} numberOfLines={1}>{profile?.displayName ?? ' '}</Text></PressScale>;
}

function Viewer({ share, onRevoke }: { share: AlbumShare; onRevoke: () => void }) {
  const st = useSt();
  const { profile } = useProfile(share.viewer), live = share.expiresAt.toMillis() > Date.now();
  return <View style={st.viewer}><Avatar uri={profile?.photoURL} size={40} /><View style={{ flex: 1 }}><Text style={st.albumTitle}>{profile?.displayName ?? 'Contato'}</Text><Text style={st.albumMeta}>{live ? 'Até ' + share.expiresAt.toDate().toLocaleDateString('pt-BR') : 'Expirado'}</Text></View><PressScale onPress={onRevoke} label="Revogar" style={st.revoke}><Text style={st.revokeText}>Revogar</Text></PressScale></View>;
}

const useSt = makeStyles(({ C }) => ({
  header: { paddingTop: 14, paddingLeft: 20, paddingRight: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontFamily: F.heavy, fontSize: 28, letterSpacing: -0.7, color: C.ink },
  newBtn: { height: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: C.yellow, flexDirection: 'row', alignItems: 'center', gap: 6 },
  newText: { fontFamily: F.heavy, fontSize: 16, color: C.onYellow },
  seg: { marginTop: 14, marginHorizontal: 20, padding: 4, borderRadius: 26, backgroundColor: C.field, flexDirection: 'row' },
  segBtn: { flex: 1, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: C.segOn, shadowColor: C.shadow, shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  segText: { fontFamily: F.semibold, fontSize: 16, color: C.ink },
  err: { marginHorizontal: 20, marginTop: 8, fontFamily: F.regular, fontSize: 13, color: C.danger },
  body: { padding: 20, gap: 14, paddingBottom: TAB_BAR_SPACE + 40 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cover: { borderRadius: 20, backgroundColor: C.field, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  dashed: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.borderStrong, backgroundColor: C.bg, gap: 8 },
  lockTag: { position: 'absolute', top: 10, left: 10, height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: 'rgba(17,24,39,.6)', flexDirection: 'row', alignItems: 'center', gap: 5 },
  lockText: { fontFamily: F.bold, fontSize: 12, color: '#FFFFFF' },
  more: { position: 'absolute', top: 8, right: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,.9)', alignItems: 'center', justifyContent: 'center' },
  albumTitle: { marginTop: 8, fontFamily: F.heavy, fontSize: 16, color: C.ink },
  albumMeta: { fontFamily: F.regular, fontSize: 13, color: C.text2 },
  newCard: { fontFamily: F.bold, fontSize: 15, color: C.ink },
  foot: { fontFamily: F.regular, fontSize: 13, lineHeight: 19, color: C.text2 },
  input: { height: 52, borderRadius: 16, backgroundColor: C.field, paddingHorizontal: 16, fontFamily: F.regular, fontSize: 16, color: C.ink },
  section: { marginTop: 6, fontFamily: F.heavy, fontSize: 13, letterSpacing: 0.4, color: C.text3, textTransform: 'uppercase' },
  pill: { flex: 1, height: 42, borderRadius: 21, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  pillOn: { backgroundColor: C.yellow, borderColor: C.yellow },
  pillText: { fontFamily: F.bold, fontSize: 14, color: C.ink },
  viewer: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  revoke: { height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: C.dangerSoft, justifyContent: 'center' },
  revokeText: { fontFamily: F.bold, fontSize: 13, color: C.danger },
}));
