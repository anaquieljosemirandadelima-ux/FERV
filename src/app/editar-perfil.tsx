import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthProvider';
import { Chip, Field, GhostButton, PressScale, PrimaryButton, Screen, Sheet } from '@/components/ui';
import { Image } from 'expo-image';
import { Icon } from '@/components/Icon';
import { Enter } from '@/components/Motion';
import { BODY_TYPES, GENDERS, INTERESTS, LIMITS, LOOKING_FOR, ORIENTATIONS, parseOptionalInt, saveProfile, STYLES, validateProfile, type ProfileEdit } from '@/lib/profile';
import { initialGallery, loadPhoto, MAX_PHOTOS, saveGallery, type GalleryItem } from '@/lib/profilePhotos';
import { pickImage } from '@/lib/imageData';
import { friendlyError } from '@/lib/errors';
import { F, S, useTheme, makeStyles } from '@/theme';

export default function EditarPerfil() {
  const { C, T } = useTheme(); const st = useSt();
  const router = useRouter();
  const { user, profile, setProfile } = useAuth();
  const [f, setF] = useState<ProfileEdit>(() => ({
    displayName: profile?.displayName ?? '', bio: profile?.bio ?? '', heightCm: profile?.heightCm ?? null, weightKg: profile?.weightKg ?? null,
    bodyType: profile?.bodyType ?? null, styles: profile?.styles ?? [], lookingFor: profile?.lookingFor ?? [], interests: profile?.interests ?? [],
    gender: profile?.gender ?? null, orientation: profile?.orientation ?? null,
  }));
  const [items, setItems] = useState<GalleryItem[]>(() => (profile ? initialGallery(profile) : []));
  const [previews, setPreviews] = useState<Record<string, string>>({}), [adding, setAdding] = useState(false), [picking, setPicking] = useState(false);
  const [select, setSelect] = useState<null | 'gender' | 'orientation'>(null);
  // Fotos já salvas: carrega para mostrar na grade.
  useEffect(() => {
    if (!user) return; let live = true;
    for (const it of items) if (it.kind === 'saved' && !previews[it.slot]) void loadPhoto(user.uid, it.slot).then((d) => { if (live && d) setPreviews((p) => ({ ...p, [it.slot]: d })); });
    return () => { live = false; };
  }, [user?.uid, items.length]);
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
      const g = await saveGallery(user.uid, profile, items);
      setProfile({ ...profile, ...f, gender: f.gender ?? null, orientation: f.orientation ?? null, displayName: f.displayName.trim(),
        ...(g.changed ? { photos: g.photos, photoURL: g.photoURL, ...(g.thumb !== undefined ? { photoThumb: g.thumb } : {}), ...(g.dropsBadge ? { verified: false } : {}) } : {}) });
      router.canGoBack() ? router.back() : router.replace('/(tabs)/perfil');
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  async function addPhoto(source: 'camera' | 'gallery') {
    if (items.length >= MAX_PHOTOS || picking) return;
    setPicking(true); setError(null);
    try { const p = await pickImage(source, { thumb: true }); if (p) setItems((x) => (x.length < MAX_PHOTOS ? [...x, { kind: 'new', data: p.data, thumb: p.thumb }] : x)); }
    catch (e) { setError(friendlyError(e)); } finally { setPicking(false); }
  }
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/perfil'));
  return (
    <Screen edges={['top', 'bottom']}>
      <View style={st.header}>
        <PressScale onPress={back} label="Voltar" style={st.back}><Icon name="back" size={26} stroke={2.4} /></PressScale>
        <Text style={st.title} accessibilityRole="header">Editar perfil</Text>
        <PressScale onPress={() => void save()} disabled={!!invalid || busy} label="Salvar" style={{ padding: 8, opacity: invalid ? 0.4 : 1 }}>{busy ? <ActivityIndicator color={C.yellowDeep} /> : <Text style={st.save}>Salvar</Text>}</PressScale>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
          <Enter kind="up" style={{ gap: 10 }}>
            <Text style={st.h}>Fotos</Text>
            <View style={st.photos}>
              {Array.from({ length: MAX_PHOTOS }, (_, i) => {
                const it = items[i];
                if (!it) return <PressScale key={'add' + i} onPress={() => setAdding(true)} disabled={picking} label="Adicionar foto" style={[st.photo, st.empty]}>
                  {picking && i === items.length ? <ActivityIndicator color={C.ink} /> : <View style={st.plus}><Icon name="plus" size={22} stroke={2.6} color={C.onYellow} /></View>}
                </PressScale>;
                const uri = it.kind === 'google' ? it.uri : it.kind === 'new' ? it.data : previews[it.slot];
                return <View key={it.kind === 'saved' ? it.slot : it.kind + i} style={st.photo}>
                  {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} accessibilityLabel={'Sua foto ' + (i + 1)} /> : <ActivityIndicator color={C.muted} />}
                  <PressScale onPress={() => setItems((x) => x.filter((_, j) => j !== i))} label={'Remover foto ' + (i + 1)} style={st.remove}><Icon name="x" size={14} color="#FFFFFF" stroke={2.6} /></PressScale>
                  {i === 0 ? <View style={st.main}><Text style={st.mainText}>Principal</Text></View>
                    : <PressScale onPress={() => setItems((x) => [x[i], ...x.filter((_, j) => j !== i)])} label={'Usar foto ' + (i + 1) + ' como principal'} style={st.makeMain}><Icon name="star" size={14} stroke={2.4} color={C.onYellow} /></PressScale>}
                </View>;
              })}
            </View>
            <Text style={st.hint}>Até {MAX_PHOTOS} fotos; a primeira é a principal. Cada foto é reduzida para caber em cerca de 500 KB.{profile.verified ? ' Foto nova tira o selo de verificado até nova verificação.' : ''}</Text>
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
          <Enter kind="up" delay={150} style={st.rows}>
            <SelectRow icon="male" label="Identidade" value={f.gender ?? 'Prefiro não dizer'} onPress={() => setSelect('gender')} />
            <SelectRow icon="user" label="Orientação" value={f.orientation ?? 'Prefiro não dizer'} onPress={() => setSelect('orientation')} />
          </Enter>
          <Group title="Porte físico">{BODY_TYPES.map((b) => <Chip key={b} label={b} on={f.bodyType === b} onPress={() => setF({ ...f, bodyType: f.bodyType === b ? null : b })} />)}</Group>
          <Group title="Tribo / Estilo">{STYLES.map((b) => <Chip key={b} label={b} on={f.styles.includes(b)} onPress={() => toggle('styles', b)} />)}</Group>
          <Group title="O que procura">{LOOKING_FOR.map((b) => <Chip key={b} label={b} on={f.lookingFor.includes(b)} onPress={() => toggle('lookingFor', b)} />)}</Group>
          <Group title={`Interesses (até ${LIMITS.maxInterests})`}>{INTERESTS.map((b) => <Chip key={b} label={b} on={f.interests.includes(b)} onPress={() => toggle('interests', b)} />)}</Group>
          {(error || invalid) && <Text style={[T.small, { color: C.danger }]} accessibilityLiveRegion="polite">{error ?? invalid}</Text>}
          <PrimaryButton title="Salvar" onPress={save} disabled={!!invalid} loading={busy} />
        </ScrollView>
      </KeyboardAvoidingView>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Adicionar foto">
        {(['camera', 'gallery'] as const).map((src) => <GhostButton key={src} title={src === 'camera' ? 'Tirar foto' : 'Escolher da galeria'} onPress={() => { setAdding(false); void addPhoto(src); }} />)}
      </Sheet>
      <Sheet open={!!select} onClose={() => setSelect(null)} title={select === 'gender' ? 'Identidade' : 'Orientação'}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip label="Prefiro não dizer" on={(select === 'gender' ? f.gender : f.orientation) == null} onPress={() => { setF({ ...f, [select === 'gender' ? 'gender' : 'orientation']: null }); setSelect(null); }} />
          {(select === 'gender' ? GENDERS : ORIENTATIONS).map((o) => <Chip key={o} label={o} on={(select === 'gender' ? f.gender : f.orientation) === o} onPress={() => { setF({ ...f, [select === 'gender' ? 'gender' : 'orientation']: o }); setSelect(null); }} />)}
        </View>
      </Sheet>
    </Screen>
  );
}

function SelectRow({ icon, label, value, onPress }: { icon: 'male' | 'user'; label: string; value: string; onPress: () => void }) {
  const st = useSt();
  return (
    <PressScale onPress={onPress} label={label + ': ' + value} style={st.select}>
      <Icon name={icon} size={20} />
      <Text style={st.selectLabel}>{label}</Text>
      <Text style={st.selectValue} numberOfLines={1}>{value}</Text>
      <Icon name="chev" size={18} stroke={2.4} />
    </PressScale>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const st = useSt();
  return (
    <View style={{ gap: 10 }}>
      <Text style={st.h}>{title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>
    </View>
  );
}

const useSt = makeStyles(({ C }) => ({
  body: { padding: S.xl, paddingTop: 4, gap: S.xl, paddingBottom: 40 },
  header: { height: 64, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontFamily: F.heavy, fontSize: 22, letterSpacing: -0.4, color: C.ink },
  save: { fontFamily: F.heavy, fontSize: 17, color: C.amber },
  h: { fontFamily: F.heavy, fontSize: 18, color: C.ink },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  photo: { width: '31%', flexGrow: 1, height: 130, borderRadius: 16, backgroundColor: C.field, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderColor: C.borderStrong, backgroundColor: C.surfaceAlt },
  plus: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center' },
  remove: { position: 'absolute', top: 6, right: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(55,65,81,.85)', alignItems: 'center', justifyContent: 'center' },
  makeMain: { position: 'absolute', left: 6, bottom: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(255,255,255,.9)', alignItems: 'center', justifyContent: 'center' },
  rows: { borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: 'hidden' },
  select: { height: 54, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  selectLabel: { flex: 1, fontFamily: F.semibold, fontSize: 16, color: C.ink },
  selectValue: { maxWidth: '45%', fontFamily: F.regular, fontSize: 15, color: C.text2 },
  main: { position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 8, height: 24, borderRadius: 12, backgroundColor: C.yellow, justifyContent: 'center' },
  mainText: { fontFamily: F.heavy, fontSize: 12, color: C.onYellow },
  hint: { fontFamily: F.regular, fontSize: 13, color: C.text3 },
  ro: { height: 52, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.surfaceAlt, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' },
  roText: { flex: 1, fontFamily: F.regular, fontSize: 16, color: C.ink },
  badge: { paddingHorizontal: 10, height: 26, borderRadius: 13, backgroundColor: C.yellowSoft, justifyContent: 'center' },
  badgeText: { fontFamily: F.heavy, fontSize: 12, color: C.ink },
  two: { flexDirection: 'row', gap: S.md },
}));
