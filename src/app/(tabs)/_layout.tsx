import { useEffect, useRef } from 'react';
import { useRelations } from '@/components/SocialUI';
import { acceptedContacts } from '@/lib/interactions';
import { watchChatWake } from '@/lib/chatV3Wake';
import { AppState } from 'react-native';
import { warmChat } from '@/lib/chatV3Session';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import {useNotificationState} from '@/context/NotificationProvider';
import { DiscoveryProvider } from '@/context/DiscoveryProvider';
import { useAuth } from '@/context/AuthProvider';
import { onboardingKey } from '@/lib/onboarding';
import { Tabs } from 'expo-router/js-tabs';
import { TabBar, TABS } from '@/components/TabBar';

export default function TabsLayout() {
  const {unread}=useNotificationState();
  const uid=useAuth().user?.uid??'',router=useRouter();
  // Primeiro acesso: mostrar a tela de permissões uma vez (localização ainda não decidida).
  useEffect(()=>{
    if(!uid)return;let live=true;
    void (async()=>{
      if(await AsyncStorage.getItem(onboardingKey(uid))==='1')return;
      const p=await Location.getForegroundPermissionsAsync().catch(()=>null);
      if(!live)return;
      if(p&&p.status!=='undetermined'){await AsyncStorage.setItem(onboardingKey(uid),'1');return;}
      router.push('/permissoes');
    })().catch(()=>{});
    return()=>{live=false;};
  },[uid,router]);
  // Conversas prontas desde a abertura do app: o contato já consegue mandar mensagem, e o que ficou na fila sai sozinho.
  const rel=useRelations('requests',uid),convs=useRef<string[]>([]);
  convs.current=acceptedContacts(uid,[...rel.sent,...rel.received]).map(r=>r.id);
  const known=convs.current.join('|');
  useEffect(()=>{
    if(!uid)return;
    let running=false,again=false;
    // Recebe as conversas só quando há aviso de mensagem nova ou o app volta; no intervalo, só entrega a fila (leve).
    const tick=(full=true)=>{
      if(AppState.currentState!=='active')return;
      if(running){again=again||full;return;}
      running=true;void warmChat(uid,full?convs.current:[]).finally(()=>{running=false;if(again){again=false;tick();}});
    };
    tick();const timer=setInterval(()=>tick(false),45000);
    const wake=watchChatWake(uid,()=>tick(),()=>{});
    const sub=AppState.addEventListener('change',s=>{if(s==='active')tick();});
    return()=>{clearInterval(timer);wake();sub.remove();};
  },[uid,known]);
  return (
    <DiscoveryProvider><Tabs
      screenOptions={{ headerShown: false, animation: 'none' }}
      tabBar={(props) => (
        <TabBar
          activeRoute={props.state.routes[props.state.index]?.name ?? 'perto'}
          onSelect={(route) => {
            const r = props.state.routes.find((x) => x.name === route);
            if (r) props.navigateToTab(r.key);
          }}
        />
      )}>
      {TABS.map((t) => <Tabs.Screen key={t.route} name={t.route} options={{ title: t.label }} />)}
      {/* Fora da barra: abre pelo toque na notificação do aparelho. */}
      <Tabs.Screen name="notificacoes" options={{ title: 'Notificações' }} />
    </Tabs></DiscoveryProvider>
  );
}
