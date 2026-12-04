import { useState } from 'react';
import { View } from 'react-native';
import { TabBar, TABS } from '@/components/TabBar';
import { NotYet } from '@/components/ui';

// Só desenvolvimento: confere a barra de abas sem precisar de login.
export default function DevAbas() {
  const [tab, setTab] = useState('perto');
  const t = TABS.find((x) => x.route === tab)!;
  return (
    <View style={{ flex: 1 }}>
      <NotYet icon={t.icon} title={t.label} stage={0} what="Prévia da barra de abas." />
      <TabBar activeRoute={tab} onSelect={setTab} badges={{ notificacoes: 3 }} />
    </View>
  );
}
