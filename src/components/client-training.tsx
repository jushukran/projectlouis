import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Card, Chips, ErrorText, Heading, Loading, Notice } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { formatDateTime, formatDay } from '@/lib/format';
import { formatSeconds, PROGRAM_REFUSAL } from '@/lib/programs';
import { supabase } from '@/lib/supabase';
import type { Program, ProgramAssignment, SetLog, WorkoutSession } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

type Session = WorkoutSession & { set_logs: (SetLog & { exercises: { name: string } })[] };

const NONE = 'none';

/** The team's view of one client's training: assign a program (assign_program) and read their logged sessions. */
export function ClientTraining({ clientId }: { clientId: string }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(async () => {
    const [programs, current, sessions] = await Promise.all([
      supabase.from('programs').select('*').eq('archived', false).order('name'),
      supabase.from('program_assignments').select('*').eq('user_id', clientId).is('ended_at', null).maybeSingle(),
      supabase
        .from('workout_sessions')
        .select('*, set_logs(*, exercises(name))')
        .eq('user_id', clientId)
        .order('started_at', { ascending: false })
        .limit(10),
    ]);
    return {
      programs: must(programs) as Program[],
      current: must(current) as ProgramAssignment | null,
      sessions: must(sessions) as Session[],
    };
  }, [clientId]);

  async function assign(programId: string | null) {
    setBusy(true);
    setNote(null);
    const { data: res, error: e } = await supabase.rpc('assign_program', { p_client: clientId, p_program: programId });
    setBusy(false);
    if (e) {
      console.error('[client] assign_program failed', e);
      return setNote(e.message);
    }
    if (!res.ok) setNote(PROGRAM_REFUSAL[res.reason] ?? res.reason);
    await reload();
  }

  if (loading && !data) return <Loading />;
  const { programs, current, sessions } = data ?? { programs: [], current: null, sessions: [] };

  return (
    <>
      <Heading>Program</Heading>
      <Card>
        <ThemedText type="small" themeColor="textSecondary">
          {current ? `Current since ${formatDay(current.started_at)}. Tap another to switch.` : 'No program assigned.'}
        </ThemedText>
        <Chips
          options={[...programs.map((p) => ({ value: p.id, label: p.name })), { value: NONE, label: 'None' }]}
          value={current?.program_id ?? NONE}
          onChange={(v) => !busy && v !== (current?.program_id ?? NONE) && assign(v === NONE ? null : v)}
        />
        {!programs.length ? (
          <ThemedText type="small" themeColor="textSecondary">
            Build a program on the Programs tab first.
          </ThemedText>
        ) : null}
        <Notice tone="warning">{note}</Notice>
      </Card>
      <ErrorText>{error}</ErrorText>

      <Heading>Recent workouts</Heading>
      {sessions.length ? (
        sessions.map((s) => {
          const byExercise = new Map<string, string[]>();
          for (const l of [...s.set_logs].sort((a, b) => a.set_no - b.set_no)) {
            if (!l.done) continue;
            const amount = l.seconds != null ? formatSeconds(l.seconds) : `${l.reps ?? '?'}`;
            const set = l.load_kg != null ? `${amount} × ${l.load_kg} kg` : amount;
            byExercise.set(l.exercises.name, [...(byExercise.get(l.exercises.name) ?? []), set]);
          }
          return (
            <Card key={s.id}>
              <View style={styles.row}>
                <ThemedText type="smallBold" style={styles.flex}>
                  {s.workout_name}
                </ThemedText>
                {s.completed_at ? <Badge label="Done" tone="success" /> : <Badge label="In progress" tone="warning" />}
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {formatDateTime(s.completed_at ?? s.started_at)}
              </ThemedText>
              {[...byExercise].map(([name, sets]) => (
                <ThemedText key={name} type="small">
                  {name}: {sets.join(', ')}
                </ThemedText>
              ))}
            </Card>
          );
        })
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing logged yet.
        </ThemedText>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
