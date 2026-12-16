import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ClientsTab } from '@/components/clients-tab';
import { CycleTab } from '@/components/cycle-tab';
import { GuidanceTab } from '@/components/guidance-tab';
import { InsightsTab } from '@/components/insights-tab';
import { LibraryTab } from '@/components/library-tab';
import { MeTab } from '@/components/me-tab';
import { ProgramsTab } from '@/components/programs-tab';
import { ProgressView } from '@/components/progress-view';
import { SettingsTab } from '@/components/settings-tab';
import { SubscriptionBanner } from '@/components/subscription';
import { TeamTab } from '@/components/team-tab';
import { TrainTab } from '@/components/train-tab';
import { Screen, TabBar, type TabItem } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';

type Tab = 'clients' | 'insights' | 'programs' | 'guidance' | 'library' | 'train' | 'cycle' | 'progress' | 'me' | 'team' | 'settings';

const TEAM_TABS: readonly TabItem<Tab>[] = [
  { value: 'clients', label: 'Clients', icon: 'users' },
  { value: 'insights', label: 'Insights', icon: 'chart-column' },
  { value: 'programs', label: 'Programs', icon: 'dumbbell' },
  { value: 'guidance', label: 'Cycle', icon: 'flower-2' },
  { value: 'library', label: 'Library', icon: 'library' },
  { value: 'team', label: 'Team', icon: 'user-cog' },
  { value: 'settings', label: 'Settings', icon: 'settings' },
];
const CUSTOMER_TABS: readonly TabItem<Tab>[] = [
  { value: 'train', label: 'Train', icon: 'dumbbell' },
  { value: 'cycle', label: 'Cycle', icon: 'flower-2' },
  { value: 'progress', label: 'Progress', icon: 'trending-up' },
  { value: 'library', label: 'Library', icon: 'library' },
  { value: 'me', label: 'Me', icon: 'circle-user' },
  { value: 'settings', label: 'Business', icon: 'building-2' },
];

/** Home for every role: content switches by state with a bottom TabBar (not router tabs). */
export default function Home() {
  const theme = useTheme();
  const { role, org, session } = useAuth();
  const [tab, setTab] = useState<Tab>(role === 'customer' ? 'me' : 'clients');
  const tabs = role === 'customer' ? CUSTOMER_TABS : TEAM_TABS;

  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.flex}>
        {/* key: a business switch remounts every tab, so no state leaks from the previous business. */}
        <Screen key={`${org?.id}-${tab}`} tabBar>
          <SubscriptionBanner />
          {tab === 'clients' ? (
            <ClientsTab />
          ) : tab === 'insights' ? (
            <InsightsTab />
          ) : tab === 'programs' ? (
            <ProgramsTab />
          ) : tab === 'guidance' ? (
            <GuidanceTab />
          ) : tab === 'library' ? (
            <LibraryTab />
          ) : tab === 'cycle' ? (
            <CycleTab />
          ) : tab === 'progress' && session ? (
            <ProgressView clientId={session.user.id} asClient />
          ) : tab === 'train' ? (
            <TrainTab />
          ) : tab === 'me' ? (
            <MeTab />
          ) : tab === 'team' ? (
            <TeamTab />
          ) : (
            <SettingsTab />
          )}
        </Screen>
      </View>
      <TabBar items={tabs} value={tab} onChange={setTab} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
