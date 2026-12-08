import { useEffect } from 'react';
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
  useEffect(()=>{
    if(!uid)return;
    const tick=()=>{if(AppState.currentState==='active')void warmChat(uid);};
    tick();const timer=setInterval(tick,60000);
    const sub=AppState.addEventListener('change',s=>{if(s==='active')tick();});
    return()=>{clearInterval(timer);sub.remove();};
  },[uid]);
  return (
    <DiscoveryProvider><Tabs
      screenOptions={{ headerShown: false, animation: 'shift' }}
      tabBar={(props) => (
        <TabBar
          badges={{notificacoes:unread}}
          activeRoute={props.state.routes[props.state.index]?.name ?? 'perto'}
          onSelect={(route) => {
            const r = props.state.routes.find((x) => x.name === route);
            if (r) props.navigateToTab(r.key);
          }}
        />
      )}>
      {TABS.map((t) => <Tabs.Screen key={t.route} name={t.route} options={{ title: t.label }} />)}
    </Tabs></DiscoveryProvider>
  );
}
