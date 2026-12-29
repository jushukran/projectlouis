import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActivityView } from '@/components/activity-view';
import { MuscleFinder } from '@/components/muscle-finder';
import { Paywall } from '@/components/paywall';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Empty, ErrorText, Heading, Loading, Segmented } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAccess } from '@/lib/access';
import { useAuth } from '@/lib/auth';
import { formatDay } from '@/lib/format';
import { useMoves } from '@/lib/moves';
import { supabase } from '@/lib/supabase';
import type { Program, ProgramAssignment, Workout, WorkoutSession } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

// programs is null when RLS hides a premium plan from a client without the programs feature.
type Current = ProgramAssignment & { programs: Program | null };
type WorkoutRow = Workout & { workout_exercises: { count: number }[] };

/** The client's Train tab: their program's workouts, its exercises by muscle, or their activities (GPS recording and manual log). */
export function TrainTab() {
  const { session } = useAuth();
  const [section, setSection] = useState<'workouts' | 'muscles' | 'activity'>('workouts');
  return (
    <>
      <Segmented
        options={[
          { value: 'workouts', label: 'Workouts' },
          { value: 'muscles', label: 'Muscles' },
          { value: 'activity', label: 'Activity' },
        ]}
        value={section}
        onChange={setSection}
      />
      {section === 'workouts' ? <Workouts /> : section === 'muscles' ? <MuscleFinder /> : session ? <ActivityView clientId={session.user.id} asClient /> : null}
    </>
  );
}

/** A client's current program: its workouts (→ /workout/[id] to log) and their recent sessions. RLS: own rows only. */
function Workouts() {
  const { session } = useAuth();
  const uid = session?.user.id ?? '';
  const { locked } = useAccess();
  const { library } = useMoves();
  const { data, error, loading } = useLoad(async () => {
    const current = must(
      await supabase.from('program_assignments').select('*, programs(*)').eq('user_id', uid).is('ended_at', null).maybeSingle(),
    ) as Current | null;
    const [workouts, sessions] = await Promise.all([
      current?.programs
        ? supabase.from('workouts').select('*, workout_exercises(count)').eq('program_id', current.program_id).order('position')
        : Promise.resolve({ data: [], error: null }),
      supabase.from('workout_sessions').select('*').eq('user_id', uid).order('started_at', { ascending: false }).limit(20),
    ]);
    return { current, workouts: must(workouts) as WorkoutRow[], sessions: must(sessions) as WorkoutSession[] };
  }, [uid]);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorText>{error}</ErrorText>;
  const { current, workouts, sessions } = data ?? { current: null, workouts: [], sessions: [] };

  return (
    <>
      {current && !current.programs ? (
        <Paywall feature="programs" items={locked.filter((i) => i.kind === 'program')} />
      ) : current?.programs ? (
        <>
          <Card>
            <ThemedText type="subtitle">{current.programs.name}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {[current.programs.weeks ? `${current.programs.weeks} weeks` : null, `Started ${formatDay(current.started_at)}`]
                .filter(Boolean)
                .join(' · ')}
            </ThemedText>
            {current.programs.description ? <ThemedText type="small">{current.programs.description}</ThemedText> : null}
          </Card>
          <Heading>Workouts</Heading>
          {workouts.length ? (
            workouts.map((w) => {
              const open = sessions.find((s) => s.workout_id === w.id && !s.completed_at);
              const last = sessions.find((s) => s.workout_id === w.id && s.completed_at);
              const n = w.workout_exercises[0]?.count ?? 0;
              return (
                <Card key={w.id} onPress={() => router.push({ pathname: '/workout/[id]', params: { id: w.id } })}>
                  <View style={styles.row}>
                    <ThemedText type="smallBold" style={styles.flex}>
                      {w.name}
                    </ThemedText>
                    {open ? <Badge label="In progress" tone="warning" /> : null}
                  </View>
                  <ThemedText type="small" themeColor="textSecondary">
                    {[`${n} exercise${n === 1 ? '' : 's'}`, last?.completed_at ? `Last done ${formatDay(last.completed_at)}` : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </ThemedText>
                </Card>
              );
            })
          ) : (
            <Empty icon="dumbbell">Your coach is still building this program.</Empty>
          )}
          {library ? (
            <Card>
              <ThemedText type="smallBold">Spot the mistake</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Watch five moves and say what’s off. Training your eye trains your form.
              </ThemedText>
              <Button title="Play" icon="eye" variant="accent" onPress={() => router.push('/quiz')} />
            </Card>
          ) : null}
        </>
      ) : (
        <Empty icon="clipboard-list">No program yet. Your coach will assign one after reviewing your intake.</Empty>
      )}
      {sessions.some((s) => s.completed_at) ? (
        <>
          <Heading>History</Heading>
          {sessions
            .filter((s) => s.completed_at)
            .map((s) => (
              <Card key={s.id}>
                <View style={styles.row}>
                  <ThemedText type="small" style={styles.flex}>
                    {s.workout_name}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {formatDay(s.completed_at!)}
                  </ThemedText>
                </View>
              </Card>
            ))}
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
