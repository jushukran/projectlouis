import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ItemsTab } from '@/components/items-tab';
import { SettingsTab } from '@/components/settings-tab';
import { SubscriptionBanner } from '@/components/subscription';
import { TeamTab } from '@/components/team-tab';
import { Screen, TabBar, type TabItem } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';

type Tab = 'items' | 'team' | 'settings';

const TEAM_TABS: readonly TabItem<Tab>[] = [
  { value: 'items', label: 'Items', icon: 'list-checks' },
  { value: 'team', label: 'Team', icon: 'users' },
  { value: 'settings', label: 'Settings', icon: 'settings' },
];
const CUSTOMER_TABS: readonly TabItem<Tab>[] = [
  { value: 'items', label: 'Items', icon: 'list-checks' },
  { value: 'settings', label: 'Business', icon: 'building-2' },
];

/** Home for every role: content switches by state with a bottom TabBar (not router tabs). */
export default function Home() {
  const theme = useTheme();
  const { role, org } = useAuth();
  const [tab, setTab] = useState<Tab>('items');
  const tabs = role === 'customer' ? CUSTOMER_TABS : TEAM_TABS;

  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.flex}>
        {/* key: a business switch remounts every tab, so no state leaks from the previous business. */}
        <Screen key={`${org?.id}-${tab}`}>
          <SubscriptionBanner />
          {tab === 'items' ? <ItemsTab /> : tab === 'team' ? <TeamTab /> : <SettingsTab />}
        </Screen>
      </View>
      <TabBar items={tabs} value={tab} onChange={setTab} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
