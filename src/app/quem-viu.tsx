import { useEffect, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthProvider';
import { usePrivateList } from '@/components/SocialUI';
import { Avatar } from '@/components/ContactRow';
import { Icon } from '@/components/Icon';
import { Enter } from '@/components/Motion';
import { VerifiedBadge } from '@/components/ProfileBadges';
import { PressScale, Screen } from '@/components/ui';
import { agoText, summarizeViews, watchViews, type ProfileView } from '@/lib/profileViews';
import { readProfile } from '@/lib/social';
import { recallPerson, rememberPerson } from '@/lib/personCache';
import { cardPhoto, type PublicProfile } from '@/lib/profile';
import { friendlyError } from '@/lib/errors';
import { F, useTheme, makeStyles } from '@/theme';

// Tela "Quem viu seu perfil" do protótipo: total dos últimos 7 dias, barras por dia e lista de visitantes.
// Uma visita = um visitante em um dia. Registros com mais de 7 dias são apagados pelo servidor.
export default function QuemViu() {
  const { C } = useTheme(); const st = useSt();
  const router = useRouter(), uid = useAuth().user?.uid ?? '';
  const [rows, setRows] = useState<ProfileView[] | null>(null), [error, setError] = useState(''), [people, setPeople] = useState<Record<string, PublicProfile | null>>({});
  const blocks = usePrivateList('blocks', uid);
  useEffect(() => { if (!uid) return; return watchViews(uid, (r) => { setRows(r); setError(''); }, (e) => setError(friendlyError(e))); }, [uid]);
  const summary = summarizeViews(rows ?? [], blocks.ids);
  const ids = summary.recent.map((r) => r.viewer).join(',');
  useEffect(() => {
    let live = true;
    for (const id of ids ? ids.split(',') : []) if (!(id in people)) void readProfile(id).then((p) => { if (live) setPeople((x) => ({ ...x, [id]: p?.visible ? p : null })); }).catch(() => { if (live) setPeople((x) => ({ ...x, [id]: null })); });
    return () => { live = false; };
  }, [ids]);
  const max = Math.max(1, ...summary.bars.map((b) => b.count));
  const visible = summary.recent.filter((r) => people[r.viewer]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/perfil'));

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={st.header}>
        <PressScale onPress={back} label="Voltar" style={st.back}><Icon name="back" size={26} stroke={2.4} /></PressScale>
        <Text style={st.title} accessibilityRole="header">Quem viu seu perfil</Text>
      </View>
      <FlatList
        data={visible}
        keyExtractor={(r) => r.viewer}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
        ListHeaderComponent={<>
          <Enter kind="up" style={st.card}>
            <View style={st.cardTop}><Text style={st.cardLabel}>Últimos 7 dias</Text><Text style={st.total}>{summary.total} {summary.total === 1 ? 'visita' : 'visitas'}</Text></View>
            <View style={st.bars}>
              {summary.bars.map((b, i) => <View key={i} style={st.barCol}>
                <View style={st.barArea}><View style={[st.bar, { height: 8 + Math.round((b.count / max) * 52), backgroundColor: b.today ? C.yellow : C.yellowLight }]} /></View>
                <Text style={st.barLabel}>{b.label}</Text>
              </View>)}
            </View>
          </Enter>
          <Text style={st.section}>RECENTES</Text>
          {error ? <Text style={st.err}>{error}</Text> : null}
          {rows && !visible.length && !error ? <Text style={st.empty}>Ninguém visitou seu perfil nos últimos 7 dias.</Text> : null}
        </>}
        renderItem={({ item, index }) => {
          const p = people[item.viewer]!, distance = recallPerson(item.viewer)?.distance;
          return (
            <Enter kind="rise" delay={Math.min(index, 10) * 30}>
              <PressScale onPress={() => { rememberPerson(item.viewer, { profile: p, distance, seen: recallPerson(item.viewer)?.seen }); router.push({ pathname: '/pessoa/[uid]', params: { uid: item.viewer } }); }} label={'Ver perfil de ' + p.displayName} style={st.row}>
                <Avatar uri={cardPhoto(p)} size={52} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <View style={st.nameRow}><Text style={st.name} numberOfLines={1}>{p.displayName}</Text>{p.verified ? <VerifiedBadge size={18} /> : null}</View>
                  {distance ? <View style={st.nameRow}><Icon name="pin" size={15} color={C.text2} /><Text style={st.meta}>{distance}</Text></View> : null}
                </View>
                <Text style={st.ago}>{agoText(item.at)}</Text>
              </PressScale>
            </Enter>
          );
        }}
      />
    </Screen>
  );
}

const useSt = makeStyles(({ C }) => ({
  header: { height: 64, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontFamily: F.heavy, fontSize: 22, letterSpacing: -0.4, color: C.ink },
  card: { borderRadius: 24, backgroundColor: C.noticeWarm, padding: 16, gap: 14 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardLabel: { fontFamily: F.bold, fontSize: 15, color: C.text2 },
  total: { fontFamily: F.heavy, fontSize: 26, letterSpacing: -0.5, color: C.ink },
  bars: { flexDirection: 'row', gap: 10 },
  barCol: { flex: 1, alignItems: 'center', gap: 6 },
  barArea: { height: 60, width: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 8 },
  barLabel: { fontFamily: F.regular, fontSize: 12, color: C.text2 },
  section: { marginTop: 22, marginBottom: 8, fontFamily: F.heavy, fontSize: 15, letterSpacing: 0.4, color: C.text2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  name: { fontFamily: F.heavy, fontSize: 18, color: C.ink, flexShrink: 1 },
  meta: { fontFamily: F.regular, fontSize: 15, color: C.text2 },
  ago: { fontFamily: F.regular, fontSize: 14, color: C.text2 },
  empty: { fontFamily: F.regular, fontSize: 15, color: C.text2, marginTop: 8 },
  err: { fontFamily: F.regular, fontSize: 13, color: C.danger },
}));
