import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MilestoneParty } from '@/components/animals';
import type { ArtName } from '@/components/art';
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
import { Banner, Screen, TabBar, type TabItem } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { useAnimal } from '@/lib/milestones';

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

// The Cycle tab has no banner: its first card shows the Muse for today's phase.
const TEAM_BANNERS: Partial<Record<Tab, { art: ArtName; title: string; line: string }>> = {
  clients: { art: 'muse-hello', title: 'Your clients', line: 'See who is thriving and who needs a nudge.' },
  insights: { art: 'muse-chart', title: 'Insights', line: 'How everyone is doing, at a glance.' },
  programs: { art: 'muse-lift', title: 'Programs', line: 'Build workouts, exercises and challenges.' },
  guidance: { art: 'muse-yoga', title: 'Cycle guidance', line: 'Food, training and self-care for every phase.' },
  library: { art: 'muse-read', title: 'Library', line: 'Guides, recipes and live classes.' },
  team: { art: 'muse-crew', title: 'Your team', line: 'Coaches and clients, all in one place.' },
  settings: { art: 'muse-shop', title: 'Your business', line: 'Make it look and work your way.' },
};
const CUSTOMER_BANNERS: typeof TEAM_BANNERS = {
  train: { art: 'muse-lift', title: 'Let’s train', line: 'Your workouts and activity.' },
  progress: { art: 'muse-trophy', title: 'Your progress', line: 'Every small win counts.' },
  library: { art: 'muse-read', title: 'Library', line: 'Guides, recipes and live classes.' },
  me: { art: 'muse-hello', title: 'All about you', line: 'What your coach knows, so your plan fits.' },
  settings: { art: 'muse-shop', title: 'Your coach', line: 'The business you train with.' },
};

/** Home for every role: content switches by state with a bottom TabBar (not router tabs). */
export default function Home() {
  const theme = useTheme();
  const { role, org, session } = useAuth();
  const [tab, setTab] = useState<Tab>(role === 'customer' ? 'me' : 'clients');
  const tabs = role === 'customer' ? CUSTOMER_TABS : TEAM_TABS;
  const animals = useAnimal(role === 'customer' ? session?.user.id : undefined);
  const banner = (role === 'customer' ? CUSTOMER_BANNERS : TEAM_BANNERS)[tab];

  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.flex}>
        {/* key: a business switch remounts every tab, so no state leaks from the previous business. */}
        <Screen key={`${org?.id}-${tab}`} tabBar>
          <SubscriptionBanner />
          {banner ? <Banner {...banner} art={tab === 'me' && animals.animal ? `animal-${animals.animal}` : banner.art} /> : null}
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
            <MeTab animals={animals} />
          ) : tab === 'team' ? (
            <TeamTab />
          ) : (
            <SettingsTab />
          )}
        </Screen>
      </View>
      {role === 'customer' ? <MilestoneParty key={org?.id} state={animals} /> : null}
      <TabBar items={tabs} value={tab} onChange={setTab} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
