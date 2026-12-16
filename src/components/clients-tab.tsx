import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PhaseTag } from '@/components/cycle-ui';
import { ThemedText } from '@/components/themed-text';
import { Badge, Card, Empty, ErrorText, Loading, Segmented, type Tone } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { addDays, localDate, predict, type Prediction } from '@/lib/cycle';
import { FLAG_LABEL, flagsOf, type Flag } from '@/lib/monitoring';
import { GOALS, labelsOf, onboardingStatus, STATUS_LABEL, type OnboardingStatus } from '@/lib/intake';
import { supabase } from '@/lib/supabase';
import type { ClientFlags, ClientProfile, CycleDay, CycleSettings, OrgPerson } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

export const STATUS_TONE: Record<OnboardingStatus, Tone> = { not_started: 'neutral', in_progress: 'warning', done: 'success' };

type Filter = 'all' | 'attention' | 'onboarding' | 'flagged';
type Summary = Pick<ClientProfile, 'user_id' | 'goals' | 'parq_flag' | 'submitted_at'>;

/** The team's client list (org_people with role customer) with each client's onboarding state. */
export function ClientsTab() {
  const { role } = useAuth();
  const [filter, setFilter] = useState<Filter>('all');
  const { data, error, loading } = useLoad(async () => {
    const today = localDate(new Date());
    const [people, profiles, cycles, periodDays, flagRows] = await Promise.all([
      supabase.from('org_people').select('*').eq('role', 'customer').order('created_at', { ascending: false }),
      supabase.from('client_profiles').select('user_id, goals, parq_flag, submitted_at'),
      // RLS: only clients who share their cycle.
      supabase.from('cycle_settings').select('user_id, status').neq('status', 'not_applicable'),
      supabase.from('cycle_days').select('user_id, day, flow').not('flow', 'is', null).gte('day', addDays(today, -400)),
      supabase.rpc('client_flags'),
    ]);
    const flags = new Map((must(flagRows) as ClientFlags[]).map((f) => [f.user_id, flagsOf(f)]));
    const byUser = new Map((must(profiles) as Summary[]).map((p) => [p.user_id, p]));
    const tracking = new Set((must(cycles) as Pick<CycleSettings, 'user_id'>[]).map((c) => c.user_id));
    const days = must(periodDays) as Pick<CycleDay, 'user_id' | 'day' | 'flow'>[];
    return (must(people) as OrgPerson[]).map((person) => ({
      person,
      profile: byUser.get(person.id) ?? null,
      cycle: tracking.has(person.id) ? predict(days.filter((d) => d.user_id === person.id), today) : null,
      // Flags only once onboarded: a new client hasn't had a week to miss yet.
      flags: (byUser.get(person.id)?.submitted_at && !person.deactivated_at ? flags.get(person.id) : null) ?? ([] as Flag[]),
    }));
  }, []);

  if (loading && !data) return <Loading />;

  const rows = (data ?? []).filter(({ person, profile, flags }) =>
    filter === 'attention'
      ? flags.length > 0
      : filter === 'flagged'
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
          { value: 'attention', label: 'Attention' },
          { value: 'onboarding', label: 'Onboarding' },
          { value: 'flagged', label: 'Health flags' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <ErrorText>{error}</ErrorText>
      {rows.length ? (
        rows.map(({ person, profile, cycle, flags }) => {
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
              {cycle?.phase ? <PhaseTag prediction={cycle as Prediction} /> : null}
              {flags.length ? (
                <View style={styles.flags}>
                  {flags.map((f) => (
                    <Badge key={f} label={FLAG_LABEL[f]} tone="warning" />
                  ))}
                </View>
              ) : null}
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
  flags: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
});
