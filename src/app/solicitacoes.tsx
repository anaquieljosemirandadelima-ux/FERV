import { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthProvider';
import { usePrivateList, useRelations } from '@/components/SocialUI';
import { Avatar, shortTime, useProfile } from '@/components/ContactRow';
import { Icon } from '@/components/Icon';
import { Enter } from '@/components/Motion';
import { PressScale, Screen } from '@/components/ui';
import { cancelRequest, respond, type Relation } from '@/lib/social';
import { latestFirst, requestTime, visibleRelations } from '@/lib/interactions';
import { friendlyError } from '@/lib/errors';
import { F, useTheme, makeStyles } from '@/theme';

// "Solicitações" do protótipo: cartões com foto em anel amarelo e botões Recusar / Aceitar.
export default function Solicitacoes() {
  const { C } = useTheme(); const st = useSt();
  const uid = useAuth().user?.uid ?? '', router = useRouter();
  const rel = useRelations('requests', uid), blocks = usePrivateList('blocks', uid);
  const [tab, setTab] = useState<'in' | 'out'>('in'), [busy, setBusy] = useState(''), [error, setError] = useState('');
  const lock = useRef(false);
  const incoming = latestFirst(visibleRelations(uid, rel.received, blocks.ids).filter((r) => r.status === 'pending'), requestTime);
  const outgoing = latestFirst(visibleRelations(uid, rel.sent, blocks.ids).filter((r) => r.status === 'pending'), requestTime);
  async function act(id: string, fn: () => Promise<void>) {
    if (lock.current) return; lock.current = true; setBusy(id); setError('');
    try { await fn(); } catch (e) { setError(friendlyError(e)); } finally { lock.current = false; setBusy(''); }
  }
  const list = tab === 'in' ? incoming : outgoing;
  return (
    <Screen edges={['top', 'bottom']}>
      <View style={st.header}>
        <PressScale onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/conversas')} label="Voltar" style={st.icon}><Icon name="back" size={26} stroke={2.2} /></PressScale>
        <Text style={st.title} accessibilityRole="header">Solicitações</Text>
      </View>
      <Text style={st.lead}>Pessoas que querem conversar com você.</Text>
      <View style={st.seg}>
        {(['in', 'out'] as const).map((t) => <PressScale key={t} onPress={() => setTab(t)} label={t === 'in' ? 'Recebidas' : 'Enviadas'} style={[st.segBtn, tab === t ? st.segOn : null]}><Text style={[st.segText, tab === t ? { fontFamily: F.heavy } : null]}>{t === 'in' ? 'Recebidas (' + incoming.length + ')' : 'Enviadas (' + outgoing.length + ')'}</Text></PressScale>)}
      </View>
      {error ? <Text style={st.err}>{error}</Text> : null}
      <ScrollView contentContainerStyle={st.body}>
        {rel.loading || blocks.loading ? <ActivityIndicator color={C.ink} /> : null}
        {!rel.loading && !list.length ? <Enter kind="fade"><Text style={st.empty}>{tab === 'in' ? 'Nenhuma solicitação nova.' : 'Nenhuma solicitação aguardando resposta.'}</Text></Enter> : null}
        {list.map((r, i) => <Enter key={r.id} kind="up" delay={i * 60}><RequestCard r={r} mine={tab === 'out'} busy={busy === r.id}
          onOpen={(other) => router.push({ pathname: '/pessoa/[uid]', params: { uid: other } })}
          onAccept={() => void act(r.id, async () => { await respond(r.id, 'accepted'); router.push({ pathname: '/chat/[id]', params: { id: r.id } }); })}
          onDecline={() => void act(r.id, () => respond(r.id, 'declined'))}
          onCancel={() => void act(r.id, () => cancelRequest(r.id))} /></Enter>)}
      </ScrollView>
    </Screen>
  );
}

function RequestCard({ r, mine, busy, onOpen, onAccept, onDecline, onCancel }: { r: Relation; mine: boolean; busy: boolean; onOpen: (uid: string) => void; onAccept: () => void; onDecline: () => void; onCancel: () => void }) {
  const { C } = useTheme(); const st = useSt();
  const other = mine ? r.to : r.from, { profile, checked } = useProfile(other);
  if (checked && !profile) {
    // Perfil oculto ou excluído: a solicitação continua podendo ser cancelada ou recusada.
    return (
      <View style={st.card}>
        <Text style={st.meta}>Perfil indisponível · {shortTime(requestTime(r))}</Text>
        <PressScale onPress={mine ? onCancel : onDecline} disabled={busy} label={mine ? 'Cancelar solicitação' : 'Recusar'} style={st.decline}>{busy ? <ActivityIndicator color={C.ink} /> : <Text style={st.btnText}>{mine ? 'Cancelar solicitação' : 'Recusar'}</Text>}</PressScale>
      </View>
    );
  }
  return (
    <View style={st.card}>
      <PressScale onPress={() => onOpen(other)} label={'Ver perfil de ' + (profile?.displayName ?? '')} style={st.person}>
        <Avatar uri={profile?.photoURL} size={64} ring />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={st.name} numberOfLines={1}>{profile ? profile.displayName + ', ' + profile.age : ' '}</Text>
          <Text style={st.meta}>{shortTime(requestTime(r))}</Text>
        </View>
      </PressScale>
      {profile?.bio ? <View style={st.msg}><Text style={st.msgText} numberOfLines={3}>{profile.bio}</Text></View> : null}
      {mine ? (
        <PressScale onPress={onCancel} disabled={busy} label="Cancelar solicitação" style={st.decline}>{busy ? <ActivityIndicator color={C.ink} /> : <Text style={st.btnText}>Cancelar solicitação</Text>}</PressScale>
      ) : (
        <View style={st.actions}>
          <PressScale onPress={onDecline} disabled={busy} label="Recusar" style={[st.decline, { flex: 1 }]}><Text style={st.btnText}>Recusar</Text></PressScale>
          <PressScale onPress={onAccept} disabled={busy} label="Aceitar" style={[st.accept, { flex: 1 }]}>{busy ? <ActivityIndicator color={C.onYellow} /> : <Text style={[st.btnText, { color: C.onYellow }]}>Aceitar</Text>}</PressScale>
        </View>
      )}
    </View>
  );
}

const useSt = makeStyles(({ C }) => ({
  header: { paddingTop: 14, paddingLeft: 6, paddingRight: 16, flexDirection: 'row', alignItems: 'center', gap: 4 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontFamily: F.heavy, fontSize: 22, letterSpacing: -0.4, color: C.ink },
  lead: { marginTop: 4, marginHorizontal: 24, fontFamily: F.regular, fontSize: 16, color: C.text2 },
  seg: { marginTop: 14, marginHorizontal: 20, padding: 4, borderRadius: 26, backgroundColor: C.field, flexDirection: 'row' },
  segBtn: { flex: 1, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: C.segOn, shadowColor: C.shadow, shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  segText: { fontFamily: F.semibold, fontSize: 15, color: C.ink },
  err: { marginHorizontal: 20, marginTop: 8, fontFamily: F.regular, fontSize: 13, color: C.danger },
  body: { padding: 20, gap: 14, paddingBottom: 40 },
  empty: { marginTop: 30, textAlign: 'center', fontFamily: F.regular, fontSize: 16, color: C.text2 },
  card: { padding: 14, gap: 12, borderRadius: 24, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, shadowColor: C.shadow, shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontFamily: F.heavy, fontSize: 18, color: C.ink },
  meta: { fontFamily: F.regular, fontSize: 14, color: C.text2 },
  msg: { padding: 14, borderRadius: 16, backgroundColor: C.field },
  msgText: { fontFamily: F.regular, fontSize: 16, lineHeight: 22, color: C.ink },
  actions: { flexDirection: 'row', gap: 10 },
  decline: { height: 48, borderRadius: 24, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  accept: { height: 48, borderRadius: 24, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: F.heavy, fontSize: 16, color: C.ink },
}));
