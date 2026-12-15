import { useRef, useState } from 'react';
import {OperationalNotices,type NoticeKind} from '@/components/OperationalNotices';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useAuth } from '@/context/AuthProvider';
import { Field, GhostButton, Notice, PrimaryButton, Screen } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { checkBirthDate, maskBirthDate } from '@/lib/age';
import { createAccount, LIMITS } from '@/lib/profile';
import { signOut } from '@/lib/googleSignIn';
import { friendlyError } from '@/lib/errors';
import { S, useTheme, makeStyles } from '@/theme';

// Cadastro progressivo depois do primeiro login com Google.
export default function Cadastro() {
  const { C, T } = useTheme(); const st = useSt();
  const { user, setProfile } = useAuth();
  const [name, setName] = useState((user?.displayName ?? '').slice(0,LIMITS.name));
  const [birth, setBirth] = useState('');
  const [agree, setAgree] = useState(false);
  const [notice,setNotice]=useState<NoticeKind|null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lock=useRef(false);
  const check = checkBirthDate(birth);
  const birthError = touched && birth.length > 0 && !check.ok ? check.error : null;
  const canSubmit = name.trim().length > 0 && name.trim().length<=LIMITS.name && check.ok && agree && !busy;

  const submit = async () => {
    setTouched(true);
    if (lock.current || !user || !check.ok || !agree || !name.trim() || name.trim().length>LIMITS.name) return;
    lock.current=true;
    setBusy(true);
    setError(null);
    try {
      const p = await createAccount({ uid: user.uid, email: user.email, displayName: name, photoURL: user.photoURL, birthDate: check.date });
      setProfile(p);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      lock.current=false;
      setBusy(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
          <Text style={[T.tabTitle, { fontSize: 30 }]} accessibilityRole="header">Seu perfil</Text>
          <Text style={T.bodyMuted}>Só mais dois dados para começar. Você pode completar o resto depois.</Text>
          <Field label="Nome que aparece no perfil" value={name} onChangeText={(t) => setName(t.slice(0, LIMITS.name))} autoComplete="name" maxLength={LIMITS.name} />
          <Field label="Data de nascimento" placeholder="DD/MM/AAAA" value={birth} keyboardType="number-pad" maxLength={10}
            onChangeText={(t) => setBirth(maskBirthDate(t))} onBlur={() => setTouched(true)} error={birthError}
            hint="Não aparece para ninguém. No perfil mostramos só a idade." />
          <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><GhostButton title="Condições de uso" onPress={()=>setNotice('usage')}/><GhostButton title="Avisos de privacidade" onPress={()=>setNotice('privacy')}/></View>
          <Pressable disabled={busy} onPress={() => setAgree(!agree)} style={st.check} accessibilityRole="checkbox" accessibilityState={{ checked: agree }}>
            <View style={[st.box, agree ? st.boxOn : null]}>{agree && <Icon name="check" size={16} stroke={3} color={C.onYellow} />}</View>
            <Text style={[T.body, { flex: 1, fontSize: 15, lineHeight: 21 }]}>Tenho 18 anos ou mais, aceito as condições de uso e declaro ter lido os avisos de privacidade.</Text>
          </Pressable>
          <Notice>A data informada é uma declaração sua. A verificação de idade por documento ou selfie entra numa etapa futura.</Notice>
          {error && <Text style={[T.small, { color: C.danger }]} accessibilityLiveRegion="polite">{error}</Text>}
          <PrimaryButton title="Criar perfil" onPress={submit} disabled={!canSubmit} loading={busy} />
          {!busy?<GhostButton title="Sair e usar outra conta" onPress={() => {void signOut().catch(e=>setError(friendlyError(e)));}} />:null}
        </ScrollView>
      </KeyboardAvoidingView>
      <OperationalNotices kind={notice} onClose={()=>setNotice(null)}/>
    </Screen>
  );
}

const useSt = makeStyles(({ C }) => ({
  body: { padding: S.xxl, paddingTop: S.x3, gap: S.lg },
  check: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 4 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: C.borderStrong, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  boxOn: { backgroundColor: C.yellow, borderColor: C.yellow },
}));
