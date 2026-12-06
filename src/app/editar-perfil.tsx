import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthProvider';
import { BackHeader, Chip, Field, PrimaryButton, Screen } from '@/components/ui';
import { BODY_TYPES, INTERESTS, LIMITS, LOOKING_FOR, parseOptionalInt, saveProfile, STYLES, validateProfile, type ProfileEdit } from '@/lib/profile';
import { friendlyError } from '@/lib/errors';
import { C, S, T } from '@/theme';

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

  return (
    <Screen edges={['top', 'bottom']}>
      <BackHeader title="Editar perfil" onBack={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/perfil')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
          <Field label="Nome" value={f.displayName} maxLength={LIMITS.name} onChangeText={(t) => setF({ ...f, displayName: t })} />
          <Field label="Sobre você" value={f.bio} multiline maxLength={LIMITS.bio} onChangeText={(t) => setF({ ...f, bio: t })} hint={`${f.bio.length}/${LIMITS.bio}`} />
          <View style={st.two}>
            <View style={{ flex: 1 }}><Field label="Altura (cm)" keyboardType="number-pad" maxLength={3} value={f.heightCm?.toString() ?? ''} onChangeText={(t) => setF({ ...f, heightCm: parseOptionalInt(t) })} placeholder="Opcional" /></View>
            <View style={{ flex: 1 }}><Field label="Peso (kg)" keyboardType="number-pad" maxLength={3} value={f.weightKg?.toString() ?? ''} onChangeText={(t) => setF({ ...f, weightKg: parseOptionalInt(t) })} placeholder="Opcional" /></View>
          </View>
          <Group title="Porte físico">{BODY_TYPES.map((b) => <Chip key={b} label={b} on={f.bodyType === b} onPress={() => setF({ ...f, bodyType: f.bodyType === b ? null : b })} />)}</Group>
          <Group title="Estilo">{STYLES.map((b) => <Chip key={b} label={b} on={f.styles.includes(b)} onPress={() => toggle('styles', b)} />)}</Group>
          <Group title="Procura">{LOOKING_FOR.map((b) => <Chip key={b} label={b} on={f.lookingFor.includes(b)} onPress={() => toggle('lookingFor', b)} />)}</Group>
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
      <Text style={T.label}>{title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>
    </View>
  );
}

const st = StyleSheet.create({
  body: { padding: S.xl, gap: S.xl, paddingBottom: 40 },
  two: { flexDirection: 'row', gap: S.md },
});
