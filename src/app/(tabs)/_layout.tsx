import { Tabs } from 'expo-router/tabs';
import { Icon, type IconName } from '../../components/ui';
import { colors } from '../../theme';

const tab = (title: string, icon: IconName) => ({
  title,
  tabBarIcon: ({ color, focused }: { color: unknown; focused: boolean }) => (
    <Icon name={(focused ? icon : `${icon}-outline`) as IconName} color={String(color ?? colors.faint)} size={24} />
  ),
});

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.faint,
        tabBarStyle: { borderTopColor: colors.line },
        tabBarLabelStyle: { fontWeight: '600' },
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.bg },
        headerTitleStyle: { fontWeight: '800', fontSize: 20, color: colors.ink },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={tab('Groups', 'people')} />
      <Tabs.Screen name="friends" options={tab('Friends', 'person')} />
      <Tabs.Screen name="activity" options={tab('Activity', 'pulse')} />
      <Tabs.Screen name="reports" options={tab('Reports', 'bar-chart')} />
      <Tabs.Screen name="account" options={tab('Account', 'settings')} />
    </Tabs>
  );
}
