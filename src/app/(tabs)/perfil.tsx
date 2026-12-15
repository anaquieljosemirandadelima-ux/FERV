import { useCallback,useEffect,useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthProvider';
import { Icon, type IconName } from '@/components/Icon';
import { GhostButton, PressScale, Screen, Toggle } from '@/components/ui';
import { Enter } from '@/components/Motion';
import { useTabBarSpace } from '@/components/TabBar';
import {pushSupported,pushEnabled,enablePush,disablePush} from '@/lib/pushNative';
import {presenceEnabled,setPresencePreference,updatePresence} from '@/lib/notificationState';
import {isModerator} from '@/lib/moderation';
import { signOut } from '@/lib/googleSignIn';
import { friendlyError } from '@/lib/errors';
import { setVisibility,setPrivateItem } from '@/lib/social';
import { usePrivateList,Feedback } from '@/components/SocialUI';
import { VerifiedBadge } from '@/components/ProfileBadges';
import { cardPhoto } from '@/lib/profile';
import { F, R, S, useTheme, makeStyles } from '@/theme';

export default function Perfil() {
  const { C, T } = useTheme(); const st = useSt();
  const tabSpace = useTabBarSpace();
  const { profile,user,setProfile } = useAuth();
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [busy,setBusy]=useState(false),[showBlocks,setShowBlocks]=useState(false);
  const [push,setPush]=useState(false),[presence,setPresence]=useState(false),[moderator,setModerator]=useState(false);
  useFocusEffect(useCallback(()=>{if(!user)return;void pushEnabled(user.uid).then(setPush);void presenceEnabled(user.uid).then(setPresence);},[user?.uid]));
  useEffect(()=>{let live=true;setModerator(false);if(user)void isModerator(user.uid).then(v=>{if(live)setModerator(v);}).catch(()=>{});return()=>{live=false;};},[user?.uid]);
  const blocks=usePrivateList('blocks',user?.uid??'');
  if (!profile||!user) return null;
  async function visibility(){if(!profile||!user||busy)return;setBusy(true);setErr(null);try{const visible=!profile.visible;await setVisibility(user.uid,visible);setProfile({...profile,visible});}catch(e){setErr(friendlyError(e));}finally{setBusy(false);}}

  const facts: [IconName, string][] = [];
  if (profile.heightCm) facts.push(['ruler', `${(profile.heightCm / 100).toFixed(2).replace('.', ',')} m`]);
  if (profile.weightKg) facts.push(['weight', `${profile.weightKg} kg`]);
  if (profile.bodyType) facts.push(['arm', profile.bodyType]);
  const tags = [...profile.styles, ...profile.lookingFor, ...profile.interests];

  const signOutAll=()=>{ void (async()=>{await Promise.race([disablePush(user.uid).catch(()=>{}),new Promise<void>(resolve=>setTimeout(resolve,18000))]);await Promise.race([updatePresence(user.uid,false).catch(()=>{}),new Promise<void>(resolve=>setTimeout(resolve,1500))]);await signOut();})().catch(e=>setErr(friendlyError(e))); };
  const go=(path:'/configuracoes'|'/editar-perfil'|'/privacidade'|'/seguranca-conversas'|'/moderacao'|'/verificar-perfil'|'/quem-viu')=>router.push(path);
  const rows:{icon:IconName;label:string;onPress?:()=>void;toggle?:{value:boolean;onChange:(v:boolean)=>void};hint?:string}[]=[
    {icon:'edit',label:'Editar perfil',onPress:()=>go('/editar-perfil')},
    {icon:'check',label:'Verificar perfil',hint:profile.verified?'Perfil verificado.':undefined,onPress:()=>go('/verificar-perfil')},
    {icon:'eye',label:'Quem viu meu perfil',onPress:()=>go('/quem-viu')},
    {icon:'pin',label:'Aparecer em Pessoas por perto',hint:profile.visible?'Quem estiver perto pode ver seu perfil.':'Perfil oculto: ninguém te encontra.',toggle:{value:profile.visible,onChange:()=>void visibility()}},
    {icon:'eye',label:'Mostrar quando estou online',hint:'Para seus contatos e para quem está perto de você.',toggle:{value:presence,onChange:(v)=>{void setPresencePreference(user.uid,v).then(()=>setPresence(v)).catch(e=>setErr(friendlyError(e)));}}},
    ...(pushSupported()?[{icon:'bell' as IconName,label:'Notificações',toggle:{value:push,onChange:(v:boolean)=>{void (v?enablePush(user.uid):disablePush(user.uid)).then(()=>setPush(v)).catch(e=>setErr(friendlyError(e)));}}}]:[]),
    {icon:'prefs',label:'Configurações',onPress:()=>go('/configuracoes')},
    {icon:'lock',label:'Privacidade e segurança',onPress:()=>go('/privacidade')},
    {icon:'shield',label:'Segurança das conversas',onPress:()=>go('/seguranca-conversas')},
    {icon:'ban',label:'Bloqueados ('+blocks.ids.length+')',onPress:()=>setShowBlocks(v=>!v)},
    ...(moderator?[{icon:'flag' as IconName,label:'Moderação',onPress:()=>go('/moderacao')}]:[]),
  ];
  return (
    <Screen>
      <View style={st.header}>
        <Enter kind="drop" style={{flex:1}}><Text style={T.tabTitle} accessibilityRole="header">Perfil</Text></Enter>
        <Enter kind="drop" delay={40}><PressScale onPress={()=>go('/editar-perfil')} label="Editar perfil" style={st.editBtn}><Icon name="edit" size={20} stroke={2.2}/></PressScale></Enter>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: S.xl, paddingBottom: tabSpace + 40, gap: S.lg }}>
        <Enter kind="up">
          <PressScale onPress={()=>router.push({pathname:'/pessoa/[uid]',params:{uid:user.uid}})} label="Ver meu perfil" style={st.card}>
            {cardPhoto(profile) ? <Image source={{ uri: cardPhoto(profile)! }} style={st.photo} contentFit="cover" transition={300} accessibilityLabel="Sua foto" />
              : <View style={[st.photo, st.noPhoto]}><Icon name="user" size={40} color={C.muted} /></View>}
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{flexDirection:'row',alignItems:'center',gap:6}}><Text style={[st.name,{flexShrink:1}]} numberOfLines={1}>{profile.displayName}, {profile.age}</Text>{profile.verified?<VerifiedBadge size={20}/>:null}</View>
              <Text style={st.link}>Ver meu perfil</Text>
            </View>
          </PressScale>
        </Enter>
        <Enter kind="up" delay={60} style={st.menu}>
          {rows.map((r,i)=>{
            const inner=<><View style={st.tile}><Icon name={r.icon} size={20} /></View><View style={{flex:1,gap:2}}><Text style={st.rowText}>{r.label}</Text>{r.hint?<Text style={T.small}>{r.hint}</Text>:null}</View>{r.toggle?<Toggle value={r.toggle.value} onChange={r.toggle.onChange} label={r.label} disabled={busy}/>:<Icon name="chev" size={20} color={C.muted} stroke={2.4} />}</>;
            return <Enter key={r.label} kind="rise" delay={80+i*30}>{r.toggle?<View style={st.row}>{inner}</View>:<Pressable onPress={r.onPress} style={({pressed})=>[st.row,pressed?{backgroundColor:C.yellowPale}:null]} accessibilityRole="button" accessibilityLabel={r.label}>{inner}</Pressable>}</Enter>;
          })}
        </Enter>
        {showBlocks?<Enter kind="drop" style={{gap:8}}><Feedback loading={blocks.loading} error={blocks.error}/>{!blocks.ids.length&&!blocks.loading?<Text style={T.small}>Ninguém bloqueado.</Text>:null}{blocks.ids.map(id=><View key={id} style={st.blockRow}><Text style={[T.small,{flex:1}]} numberOfLines={1}>Conta {id.slice(0,10)}…</Text><GhostButton title="Desbloquear" onPress={()=>{void setPrivateItem('blocks',user.uid,id,false).catch(e=>setErr(friendlyError(e)));}}/></View>)}</Enter>:null}
        {err && <Text style={[T.small, { color: C.danger }]}>{err}</Text>}
        <Enter kind="rise" delay={360}>
          <Pressable onPress={signOutAll} style={({pressed})=>[st.row,st.menu,pressed?{backgroundColor:C.dangerPale}:null]} accessibilityRole="button" accessibilityLabel="Sair">
            <View style={[st.tile,{backgroundColor:C.dangerPale}]}><Icon name="logout" size={20} color={C.danger}/></View><Text style={[st.rowText,{flex:1,color:C.danger}]}>Sair</Text>
          </Pressable>
        </Enter>
      </ScrollView>
    </Screen>
  );
}

const useSt = makeStyles(({ C }) => ({
  header: { paddingTop: 14, paddingHorizontal: 20, paddingBottom: 10, flexDirection: 'row', alignItems: 'center' },
  editBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: F.heavy, fontSize: 20, color: C.ink },
  link: { fontFamily: F.bold, fontSize: 16, color: C.amber },
  menu: { borderRadius: 24, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, padding: 6, shadowColor: C.shadow, shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  rowText: { fontFamily: F.semibold, fontSize: 17, color: C.ink },
  blockRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  card: { flexDirection: 'row', gap: S.lg, alignItems: 'center' },
  photo: { width: 76, height: 76, borderRadius: 38, backgroundColor: C.field },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fact: { flexDirection: 'row', gap: 6, alignItems: 'center', height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: C.field },
  tag: { height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: C.yellowSoft, justifyContent: 'center' },
  factText: { fontFamily: F.semibold, fontSize: 14, color: C.ink },
  row: { minHeight: 64, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 10, paddingVertical: 8 },
  tile: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' },
}));
