import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthProvider';
import { Icon, type IconName } from '@/components/Icon';
import { GhostButton, PressScale, Screen, TabHeader } from '@/components/ui';
import { TAB_BAR_SPACE } from '@/components/TabBar';
import { signOut } from '@/lib/googleSignIn';
import { friendlyError } from '@/lib/errors';
import { setVisibility,setPrivateItem } from '@/lib/social';
import { usePrivateList,Feedback } from '@/components/SocialUI';
import { C, F, R, S, T } from '@/theme';

export default function Perfil() {
  const { profile,user,setProfile } = useAuth();
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [busy,setBusy]=useState(false),[showBlocks,setShowBlocks]=useState(false);
  const blocks=usePrivateList('blocks',user?.uid??'');
  if (!profile||!user) return null;
  async function visibility(){if(!profile||!user||busy)return;setBusy(true);setErr(null);try{const visible=!profile.visible;await setVisibility(user.uid,visible);setProfile({...profile,visible});}catch(e){setErr(friendlyError(e));}finally{setBusy(false);}}

  const facts: [IconName, string][] = [];
  if (profile.heightCm) facts.push(['ruler', `${(profile.heightCm / 100).toFixed(2).replace('.', ',')} m`]);
  if (profile.weightKg) facts.push(['weight', `${profile.weightKg} kg`]);
  if (profile.bodyType) facts.push(['arm', profile.bodyType]);
  const tags = [...profile.styles, ...profile.lookingFor, ...profile.interests];

  return (
    <Screen>
      <TabHeader icon="user" title="Perfil" />
      <ScrollView contentContainerStyle={{ padding: S.xl, paddingBottom: TAB_BAR_SPACE + 40, gap: S.lg }}>
        <View style={st.card}>
          {profile.photoURL ? <Image source={{ uri: profile.photoURL }} style={st.photo} contentFit="cover" accessibilityLabel="Sua foto" />
            : <View style={[st.photo, st.noPhoto]}><Icon name="user" size={40} color={C.muted} /></View>}
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[T.title, { fontSize: 22 }]} numberOfLines={1}>{profile.displayName}, {profile.age}</Text>
            <Text style={T.small} numberOfLines={3}>{profile.bio || 'Sem descrição ainda.'}</Text>
          </View>
        </View>
        {facts.length > 0 && (
          <View style={st.wrap}>{facts.map(([i, t]) => <View key={t} style={st.fact}><Icon name={i} size={18} color={C.text2} /><Text style={st.factText}>{t}</Text></View>)}</View>
        )}
        {tags.length > 0 && <View style={st.wrap}>{tags.map((t) => <View key={t} style={st.tag}><Text style={st.factText}>{t}</Text></View>)}</View>}
        <PressScale onPress={() => router.push('/editar-perfil')} label="Editar perfil" style={st.row}>
          <View style={st.tile}><Icon name="edit" size={20} /></View>
          <Text style={[T.body, { flex: 1, fontFamily: F.bold }]}>Editar perfil</Text>
          <Icon name="chev" size={20} color={C.muted} stroke={2.4} />
        </PressScale>
        <Text style={T.label}>Privacidade</Text>
        <GhostButton title="Segurança das conversas" onPress={()=>router.push('/seguranca-conversas')}/>
        <GhostButton title={profile.visible?'Ocultar meu perfil':'Tornar perfil visível'} onPress={()=>void visibility()}/>
        <Text style={T.small}>{profile.visible?'Seu perfil pode ser encontrado. A descoberta por GPS é opcional.':'Perfil oculto; a descoberta foi desativada.'}</Text>
        <GhostButton title={'Bloqueados ('+blocks.ids.length+')'} onPress={()=>setShowBlocks(v=>!v)}/>
        {showBlocks?<View style={{gap:8}}><Feedback loading={blocks.loading} error={blocks.error}/>{blocks.ids.map(id=><View key={id} style={{gap:6}}><Text style={T.small} numberOfLines={1}>Conta {id.slice(0,10)}…</Text><GhostButton title="Desbloquear" onPress={()=>{void setPrivateItem('blocks',user.uid,id,false).catch(e=>setErr(friendlyError(e)));}}/></View>)}</View>:null}
        {err && <Text style={[T.small, { color: C.danger }]}>{err}</Text>}
        <GhostButton title="Sair" danger onPress={() => { signOut().catch((e) => setErr(friendlyError(e))); }} />
      </ScrollView>
    </Screen>
  );
}

const st = StyleSheet.create({
  card: { flexDirection: 'row', gap: S.lg, alignItems: 'center' },
  photo: { width: 88, height: 88, borderRadius: 44, backgroundColor: C.field },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fact: { flexDirection: 'row', gap: 6, alignItems: 'center', height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: C.field },
  tag: { height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: C.yellowSoft, justifyContent: 'center' },
  factText: { fontFamily: F.semibold, fontSize: 14, color: C.ink },
  row: { height: 58, borderRadius: R.field, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, borderWidth: 1, borderColor: C.line },
  tile: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
});
