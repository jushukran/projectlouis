import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Art } from '@/components/art';
import { PhaseTag } from '@/components/cycle-ui';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Chips, Empty, ErrorText, Loading, Notice, Segmented, type Tone } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { addDays, localDate, predict, type Prediction } from '@/lib/cycle';
import { FLAG_LABEL, flagsOf, type Flag } from '@/lib/monitoring';
import { GOALS, labelsOf, onboardingStatus, STATUS_LABEL, type OnboardingStatus } from '@/lib/intake';
import { useClientAnimals } from '@/lib/milestones';
import { supabase } from '@/lib/supabase';
import type { ClientCoach, ClientFlags, ClientProfile, CycleDay, CycleSettings, OrgPerson } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

export const STATUS_TONE: Record<OnboardingStatus, Tone> = { not_started: 'neutral', in_progress: 'warning', done: 'success' };

type Filter = 'all' | 'attention' | 'onboarding' | 'flagged';
type Summary = Pick<ClientProfile, 'user_id' | 'goals' | 'parq_flag' | 'submitted_at'>;
/** Owner's coach filter: any coach, unassigned, or one coach's user id. */
type CoachFilter = 'any' | 'none' | string;

const ASSIGN_REFUSED: Record<string, string> = {
  not_owner: 'Only the owner assigns coaches.',
  not_client: 'That person is no longer a client.',
  not_coach: 'That coach is no longer on the team.',
};

/**
 * The team's client list (org_people with role customer) with each client's onboarding state. RLS scopes it: the
 * owner sees every client, staff only those assigned to them. The owner also filters by coach and assigns them.
 */
export function ClientsTab() {
  const { role } = useAuth();
  const owner = role === 'owner';
  const [filter, setFilter] = useState<Filter>('all');
  const [coachFilter, setCoachFilter] = useState<CoachFilter>('any');
  const [assigning, setAssigning] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(async () => {
    const today = localDate(new Date());
    const [people, profiles, cycles, periodDays, flagRows, teamRows, assignRows] = await Promise.all([
      supabase.from('org_people').select('*').eq('role', 'customer').order('created_at', { ascending: false }),
      supabase.from('client_profiles').select('user_id, goals, parq_flag, submitted_at'),
      // RLS: only clients who share their cycle.
      supabase.from('cycle_settings').select('user_id, status').neq('status', 'not_applicable'),
      supabase.from('cycle_days').select('user_id, day, flow').not('flow', 'is', null).gte('day', addDays(today, -400)),
      supabase.rpc('client_flags'),
      owner
        ? supabase.from('org_people').select('*').in('role', ['owner', 'staff']).is('deactivated_at', null).order('full_name')
        : Promise.resolve({ data: [], error: null }),
      owner ? supabase.from('client_coaches').select('client_id, coach_id') : Promise.resolve({ data: [], error: null }),
    ]);
    const coaches = must(teamRows) as OrgPerson[];
    const coachOf = new Map(
      (must(assignRows) as Pick<ClientCoach, 'client_id' | 'coach_id'>[]).map((a) => [a.client_id, a.coach_id]),
    );
    const flags = new Map((must(flagRows) as ClientFlags[]).map((f) => [f.user_id, flagsOf(f)]));
    const byUser = new Map((must(profiles) as Summary[]).map((p) => [p.user_id, p]));
    const tracking = new Set((must(cycles) as Pick<CycleSettings, 'user_id'>[]).map((c) => c.user_id));
    const days = must(periodDays) as Pick<CycleDay, 'user_id' | 'day' | 'flow'>[];
    const clients = (must(people) as OrgPerson[]).map((person) => ({
      person,
      coachId: coachOf.get(person.id) ?? null,
      profile: byUser.get(person.id) ?? null,
      cycle: tracking.has(person.id) ? predict(days.filter((d) => d.user_id === person.id), today) : null,
      // Flags only once onboarded: a new client hasn't had a week to miss yet.
      flags: (byUser.get(person.id)?.submitted_at && !person.deactivated_at ? flags.get(person.id) : null) ?? ([] as Flag[]),
    }));
    return { clients, coaches };
  }, [owner]);

  async function assign(client: string, coach: string | null) {
    setBusy(client);
    setNote(null);
    const { data: res, error: e } = await supabase.rpc('assign_coach', { p_client: client, p_coach: coach });
    setBusy(null);
    if (e) {
      console.error('[clients] assign_coach failed', client, e);
      return setNote(e.message);
    }
    if (!res.ok) setNote(ASSIGN_REFUSED[res.reason] ?? `Couldn't assign (${res.reason}).`);
    await reload();
  }

  const animals = useClientAnimals();

  if (loading && !data) return <Loading />;

  const coaches = data?.coaches ?? [];
  const coachName = new Map(coaches.map((c) => [c.id, c.full_name || c.email]));
  const coachOptions = [{ value: 'none', label: 'None' }, ...coaches.map((c) => ({ value: c.id, label: c.full_name || c.email }))];
  const rows = (data?.clients ?? []).filter(
    ({ person, profile, flags, coachId }) =>
      (coachFilter === 'any' || (coachFilter === 'none' ? !coachId : coachId === coachFilter)) &&
      (filter === 'attention'
        ? flags.length > 0
        : filter === 'flagged'
        ? profile?.parq_flag
        : filter === 'onboarding'
          ? !person.deactivated_at && onboardingStatus(profile) !== 'done'
          : true),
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
      {owner && coaches.length ? (
        <>
          <Chips
            options={[{ value: 'any', label: 'Any coach' }, { value: 'none', label: 'Unassigned' }, ...coachOptions.slice(1)]}
            value={coachFilter}
            onChange={setCoachFilter}
          />
          <Button
            title={assigning ? 'Done assigning' : 'Assign coach'}
            icon={assigning ? 'check' : 'user-plus'}
            variant="secondary"
            onPress={() => setAssigning(!assigning)}
          />
          {assigning ? (
            <Notice>Pick a coach for each client. Coaches see only their own clients; unassigned clients only you.</Notice>
          ) : null}
        </>
      ) : null}
      <ErrorText>{error ?? note}</ErrorText>
      {rows.length ? (
        rows.map(({ person, profile, cycle, flags, coachId }) => {
          const status = onboardingStatus(profile);
          const goals = profile ? labelsOf(GOALS, profile.goals) : [];
          return (
            // Assigning: no card press, so the coach chips aren't buttons inside a button (RN web).
            <Card
              key={person.id}
              onPress={assigning ? undefined : () => router.push({ pathname: '/client/[id]', params: { id: person.id } })}>
              <View style={styles.row}>
                {animals.get(person.id) ? <Art name={`animal-${animals.get(person.id)!}`} size={32} /> : null}
                <ThemedText type="smallBold" style={styles.flex} numberOfLines={1}>
                  {person.full_name || person.email}
                </ThemedText>
                {profile?.parq_flag ? <Badge label="Health flag" tone="danger" /> : null}
                <Badge label={STATUS_LABEL[status]} tone={STATUS_TONE[status]} />
              </View>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {goals.length ? goals.join(' · ') : person.email}
              </ThemedText>
              {owner && coaches.length && !assigning ? (
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {coachId ? `Coach: ${coachName.get(coachId) ?? 'Former coach'}` : 'No coach yet'}
                </ThemedText>
              ) : null}
              {assigning ? (
                <View style={busy === person.id ? styles.busy : undefined}>
                  <Chips
                    options={coachOptions}
                    value={coachId ?? 'none'}
                    onChange={(v) => assign(person.id, v === 'none' ? null : v)}
                  />
                </View>
              ) : null}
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
          {filter !== 'all' || coachFilter !== 'any'
            ? 'No clients here.'
            : owner
              ? 'No clients yet. Invite one from the Team tab, or share your business link.'
              : 'No clients assigned to you yet. The owner assigns clients to coaches.'}
        </Empty>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flags: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  busy: { opacity: 0.5 },
});
