import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthProvider';
import { Chip, Field, PressScale, PrimaryButton, Screen } from '@/components/ui';
import { Image } from 'expo-image';
import { Icon } from '@/components/Icon';
import { Enter } from '@/components/Motion';
import { BODY_TYPES, INTERESTS, LIMITS, LOOKING_FOR, parseOptionalInt, saveProfile, STYLES, validateProfile, type ProfileEdit } from '@/lib/profile';
import { friendlyError } from '@/lib/errors';
import { C, F, S, T } from '@/theme';

export default function EditarPerfil() {
  const router = useRouter();
  const { user, profile, setProfile } = useAuth();
  const [f, setF] = useState<ProfileEdit>(() => ({
    displayName: profile?.displayName ?? '', bio: profile?.bio ?? '', heightCm: profile?.heightCm ?? null, weightKg: profile?.weightKg ?? null,
    bodyType: profile?.bodyType ?? null, styles: profile?.styles ?? [], lookingFor: profile?.lookingFor ?? [], interests: profile?.interests ?? [],
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user || !profile) return null;

  const toggle = (key: 'styles' | 'lookingFor' | 'interests', v: string) =>
    setF((p) => ({ ...p, [key]: p[key].includes(v) ? p[key].filter((x) => x !== v) : [...p[key], v] }));
  const invalid = validateProfile(f);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveProfile(user.uid, f);
      setProfile({ ...profile, ...f, displayName: f.displayName.trim() });
      router.canGoBack() ? router.back() : router.replace('/(tabs)/perfil');
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/perfil'));
  return (
    <Screen edges={['top', 'bottom']}>
      <View style={st.header}>
        <PressScale onPress={back} label="Voltar" style={st.back}><Icon name="back" size={26} stroke={2.4} /></PressScale>
        <Text style={st.title} accessibilityRole="header">Editar perfil</Text>
        <PressScale onPress={() => void save()} disabled={!!invalid || busy} label="Salvar" style={{ padding: 8, opacity: invalid ? 0.4 : 1 }}>{busy ? <ActivityIndicator color={C.yellowDeep} /> : <Text style={st.save}>Salvar</Text>}</PressScale>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
          <Enter kind="up" style={{ gap: 10 }}>
            <Text style={st.h}>Foto</Text>
            <View style={st.photos}>
              <View style={st.photo}>
                {profile.photoURL ? <Image source={{ uri: profile.photoURL }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} accessibilityLabel="Sua foto" /> : <Icon name="user" size={40} color={C.muted} />}
                <View style={st.main}><Text style={st.mainText}>Principal</Text></View>
              </View>
            </View>
            <Text style={st.hint}>Sua foto vem da conta Google.</Text>
          </Enter>
          <Enter kind="up" delay={50}><Field label="Nome de exibição" value={f.displayName} maxLength={LIMITS.name} onChangeText={(t) => setF({ ...f, displayName: t })} /></Enter>
          <Enter kind="up" delay={80} style={{ gap: 6 }}>
            <Text style={T.label}>Idade</Text>
            <View style={st.ro}><Text style={st.roText}>{profile.age} anos</Text><View style={st.badge}><Text style={st.badgeText}>Do cadastro</Text></View></View>
            <Text style={st.hint}>Só a idade aparece no perfil.</Text>
          </Enter>
          <Enter kind="up" delay={110}><Field label="Sobre mim" value={f.bio} multiline maxLength={LIMITS.bio} onChangeText={(t) => setF({ ...f, bio: t })} hint={`${f.bio.length}/${LIMITS.bio}`} /></Enter>
          <Enter kind="up" delay={140} style={st.two}>
            <View style={{ flex: 1 }}><Field label="Altura (cm)" keyboardType="number-pad" maxLength={3} value={f.heightCm?.toString() ?? ''} onChangeText={(t) => setF({ ...f, heightCm: parseOptionalInt(t) })} placeholder="Opcional" /></View>
            <View style={{ flex: 1 }}><Field label="Peso (kg)" keyboardType="number-pad" maxLength={3} value={f.weightKg?.toString() ?? ''} onChangeText={(t) => setF({ ...f, weightKg: parseOptionalInt(t) })} placeholder="Opcional" /></View>
          </Enter>
          <Group title="Porte físico">{BODY_TYPES.map((b) => <Chip key={b} label={b} on={f.bodyType === b} onPress={() => setF({ ...f, bodyType: f.bodyType === b ? null : b })} />)}</Group>
          <Group title="Tribo / Estilo">{STYLES.map((b) => <Chip key={b} label={b} on={f.styles.includes(b)} onPress={() => toggle('styles', b)} />)}</Group>
          <Group title="O que procura">{LOOKING_FOR.map((b) => <Chip key={b} label={b} on={f.lookingFor.includes(b)} onPress={() => toggle('lookingFor', b)} />)}</Group>
          <Group title={`Interesses (até ${LIMITS.maxInterests})`}>{INTERESTS.map((b) => <Chip key={b} label={b} on={f.interests.includes(b)} onPress={() => toggle('interests', b)} />)}</Group>
          {(error || invalid) && <Text style={[T.small, { color: C.danger }]} accessibilityLiveRegion="polite">{error ?? invalid}</Text>}
          <PrimaryButton title="Salvar" onPress={save} disabled={!!invalid} loading={busy} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <Text style={st.h}>{title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>
    </View>
  );
}

const st = StyleSheet.create({
  body: { padding: S.xl, paddingTop: 4, gap: S.xl, paddingBottom: 40 },
  header: { height: 64, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontFamily: F.heavy, fontSize: 22, letterSpacing: -0.4, color: C.ink },
  save: { fontFamily: F.heavy, fontSize: 17, color: '#A16207' },
  h: { fontFamily: F.heavy, fontSize: 18, color: C.ink },
  photos: { flexDirection: 'row', gap: 10 },
  photo: { width: 112, height: 130, borderRadius: 16, backgroundColor: C.field, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  main: { position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 8, height: 24, borderRadius: 12, backgroundColor: C.yellow, justifyContent: 'center' },
  mainText: { fontFamily: F.heavy, fontSize: 12, color: C.ink },
  hint: { fontFamily: F.regular, fontSize: 13, color: C.text3 },
  ro: { height: 52, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: '#FAFAF9', paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' },
  roText: { flex: 1, fontFamily: F.regular, fontSize: 16, color: C.ink },
  badge: { paddingHorizontal: 10, height: 26, borderRadius: 13, backgroundColor: C.yellowSoft, justifyContent: 'center' },
  badgeText: { fontFamily: F.heavy, fontSize: 12, color: C.ink },
  two: { flexDirection: 'row', gap: S.md },
});
