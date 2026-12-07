import { DiscoveryProvider } from '@/context/DiscoveryProvider';
import { Tabs } from 'expo-router/js-tabs';
import { TabBar, TABS } from '@/components/TabBar';

export default function TabsLayout() {
  return (
    <DiscoveryProvider><Tabs
      screenOptions={{ headerShown: false, animation: 'shift' }}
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
    </Tabs></DiscoveryProvider>
  );
}
