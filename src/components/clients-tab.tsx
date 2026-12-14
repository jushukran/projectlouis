import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Card, Empty, ErrorText, Loading, Segmented, type Tone } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { GOALS, labelsOf, onboardingStatus, STATUS_LABEL, type OnboardingStatus } from '@/lib/intake';
import { supabase } from '@/lib/supabase';
import type { ClientProfile, OrgPerson } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

export const STATUS_TONE: Record<OnboardingStatus, Tone> = { not_started: 'neutral', in_progress: 'warning', done: 'success' };

type Filter = 'all' | 'onboarding' | 'flagged';
type Summary = Pick<ClientProfile, 'user_id' | 'goals' | 'parq_flag' | 'submitted_at'>;

/** The team's client list (org_people with role customer) with each client's onboarding state. */
export function ClientsTab() {
  const { role } = useAuth();
  const [filter, setFilter] = useState<Filter>('all');
  const { data, error, loading } = useLoad(async () => {
    const [people, profiles] = await Promise.all([
      supabase.from('org_people').select('*').eq('role', 'customer').order('created_at', { ascending: false }),
      supabase.from('client_profiles').select('user_id, goals, parq_flag, submitted_at'),
    ]);
    const byUser = new Map((must(profiles) as Summary[]).map((p) => [p.user_id, p]));
    return (must(people) as OrgPerson[]).map((person) => ({ person, profile: byUser.get(person.id) ?? null }));
  }, []);

  if (loading && !data) return <Loading />;

  const rows = (data ?? []).filter(({ person, profile }) =>
    filter === 'flagged'
      ? profile?.parq_flag
      : filter === 'onboarding'
        ? !person.deactivated_at && onboardingStatus(profile) !== 'done'
        : true,
  );

  return (
    <>
      <Segmented
        options={[
          { value: 'all', label: 'All' },
          { value: 'onboarding', label: 'Onboarding' },
          { value: 'flagged', label: 'Health flags' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <ErrorText>{error}</ErrorText>
      {rows.length ? (
        rows.map(({ person, profile }) => {
          const status = onboardingStatus(profile);
          const goals = profile ? labelsOf(GOALS, profile.goals) : [];
          return (
            <Card key={person.id} onPress={() => router.push({ pathname: '/client/[id]', params: { id: person.id } })}>
              <View style={styles.row}>
                <ThemedText type="smallBold" style={styles.flex} numberOfLines={1}>
                  {person.full_name || person.email}
                </ThemedText>
                {profile?.parq_flag ? <Badge label="Health flag" tone="danger" /> : null}
                <Badge label={STATUS_LABEL[status]} tone={STATUS_TONE[status]} />
              </View>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {goals.length ? goals.join(' · ') : person.email}
              </ThemedText>
            </Card>
          );
        })
      ) : (
        <Empty icon="users">
          {filter !== 'all'
            ? 'No clients here.'
            : role === 'owner'
              ? 'No clients yet. Invite one from the Team tab, or share your business link.'
              : 'No clients yet.'}
        </Empty>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
