import { useEffect, useState } from 'react';
import { ScrollView, Share, Text, View } from 'react-native';
import { diagText } from '@/lib/diagLog';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthProvider';
import { LinkRow, Section, SettingsHeader, ToggleRow } from '@/components/SettingsUI';
import { PressScale, Screen } from '@/components/ui';
import { disablePush, enablePush, pushEnabled, pushSupported } from '@/lib/pushNative';
import { setSetting, TEXT_SCALE, useSettings } from '@/lib/settings';
import { friendlyError } from '@/lib/errors';
import { F, useTheme, makeStyles } from '@/theme';

const SIZES = [['small', 'Pequeno'], ['medium', 'Médio'], ['large', 'Grande']] as const;

export default function Configuracoes() {
  const { C } = useTheme(); const st = useSt();
  const { user } = useAuth(), router = useRouter(), settings = useSettings();
  const [diagOpen, setDiagOpen] = useState(false), [push, setPush] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (user) void pushEnabled(user.uid).then(setPush); }, [user?.uid]);
  if (!user) return null;
  const togglePush = (v: boolean) => { if (busy) return; setBusy(true); setErr(null); void (v ? enablePush(user.uid) : disablePush(user.uid)).then(() => setPush(v)).catch((e) => setErr(friendlyError(e))).finally(() => setBusy(false)); };
  return (
    <Screen edges={['top', 'bottom']}>
      <SettingsHeader title="Configurações" />
      <ScrollView contentContainerStyle={st.body}>
        <Section title="Conta">
          <LinkRow icon="user" label="Conta Google" value={user.email ? 'Conectada' : ''} onPress={() => router.push('/(tabs)/perfil')} />
          <LinkRow icon="globe" label="Idioma" value="Português (Brasil)" onPress={() => {}} />
          <LinkRow icon="lock" label="Privacidade e segurança" onPress={() => router.push('/privacidade')} last />
        </Section>
        <Section title="Notificações" delay={60}>
          {pushSupported() ? <ToggleRow label="Notificações no celular" hint="Mensagens, curtidas, pedidos e chamadas." value={push} onChange={togglePush} disabled={busy} last />
            : <Text style={[st.note, { paddingVertical: 14 }]}>Notificações estão disponíveis no app Android.</Text>}
        </Section>
        <Section title="Conversas" delay={120}>
          <View style={{ paddingVertical: 14, gap: 12 }}>
            <Text style={st.label}>Tamanho do texto</Text>
            <View style={st.seg}>{SIZES.map(([k, l]) => <PressScale key={k} onPress={() => void setSetting('textSize', k)} label={l} role="tab" style={[st.segBtn, settings.textSize === k ? st.segOn : null]}><Text style={[st.segText, { fontSize: 15 * TEXT_SCALE[k] }, settings.textSize === k ? { fontFamily: F.heavy, color: C.onYellow } : null]}>{l}</Text></PressScale>)}</View>
            <View style={st.preview}><Text style={{ fontFamily: F.regular, fontSize: 16 * TEXT_SCALE[settings.textSize], lineHeight: 22 * TEXT_SCALE[settings.textSize], color: C.ink }}>Assim ficam as mensagens na conversa.</Text></View>
          </View>
        </Section>
        <Section title="Mais" delay={180}>
          <LinkRow icon="shield" label="Segurança das conversas" onPress={() => router.push('/seguranca-conversas')} />
          <LinkRow icon="info" label="Diagnóstico técnico" value={diagOpen ? 'Ocultar' : ''} onPress={() => setDiagOpen((v) => !v)} last />
        </Section>
        {diagOpen ? <View style={st.diag}>
          <Text style={st.note}>Só tempos e códigos das operações. Sem mensagens, nomes ou localização.</Text>
          <Text style={st.diagText} selectable>{diagText() || 'Nada registrado ainda. Use o app e volte aqui.'}</Text>
          <PressScale onPress={() => void Share.share({ message: 'Diagnóstico FERV\n' + diagText() })} label="Enviar diagnóstico" style={st.diagBtn}><Text style={[st.label, { color: C.onYellow }]}>Enviar diagnóstico</Text></PressScale>
        </View> : null}
        {err ? <Text style={[st.note, { color: C.danger }]}>{err}</Text> : null}
      </ScrollView>
    </Screen>
  );
}

const useSt = makeStyles(({ C }) => ({
  body: { paddingHorizontal: 16, paddingBottom: 40, gap: 22 },
  label: { fontFamily: F.bold, fontSize: 16, color: C.ink },
  note: { fontFamily: F.regular, fontSize: 13, color: C.text3 },
  seg: { padding: 4, borderRadius: 24, backgroundColor: C.field, flexDirection: 'row' },
  segBtn: { flex: 1, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: C.yellow },
  segText: { fontFamily: F.semibold, color: C.ink },
  diag: { gap: 10 },
  diagText: { fontFamily: 'monospace', fontSize: 11, color: C.ink, backgroundColor: C.field, borderRadius: 12, padding: 10 },
  diagBtn: { height: 48, borderRadius: 24, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center' },
  preview: { alignSelf: 'flex-end', maxWidth: '85%', padding: 12, borderRadius: 18, borderTopRightRadius: 6, backgroundColor: C.yellowLight },
}));
