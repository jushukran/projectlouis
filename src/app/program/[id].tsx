import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AccessChips } from '@/components/paywall';
import { ThemedText } from '@/components/themed-text';
import {
  Banner,
  Badge,
  Button,
  Card,
  Chips,
  Empty,
  ErrorText,
  Field,
  Heading,
  Icon,
  type IconName,
  Loading,
  Screen,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { EFFORTS, formatTarget, MUSCLES, REPS, REST, SECONDS, SETS, WEEKS } from '@/lib/programs';
import { supabase } from '@/lib/supabase';
import type { Effort, Exercise, Muscle, Program, RestSeconds, Workout, WorkoutEntry } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

type Entry = WorkoutEntry & { exercises: Pick<Exercise, 'name' | 'measure'> };
type Data = { program: Program | null; workouts: Workout[]; entries: Entry[]; library: Exercise[] };
type Editing = { workoutId: string; entry: Entry | null; exercise: Exercise | null } | null;

/** The team builds one program: details, workouts in order, and each workout's exercise entries (direct writes, RLS team_all). */
export default function ProgramScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [editing, setEditing] = useState<Editing>(null);
  const [newWorkout, setNewWorkout] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(async (): Promise<Data> => {
    const [program, workouts, entries, library] = await Promise.all([
      supabase.from('programs').select('*').eq('id', id).maybeSingle(),
      supabase.from('workouts').select('*').eq('program_id', id).order('position').order('created_at'),
      supabase.from('workout_exercises').select('*, exercises(name, measure), workouts!inner(program_id)').eq('workouts.program_id', id).order('position'),
      supabase.from('exercises').select('*').eq('archived', false).order('name'),
    ]);
    return {
      program: must(program) as Program | null,
      workouts: must(workouts) as Workout[],
      entries: must(entries) as Entry[],
      library: must(library) as Exercise[],
    };
  }, [id]);

  /** Runs a write, shows its error, reloads. */
  async function run(label: string, write: PromiseLike<{ error: { message: string } | null }>) {
    setActionError(null);
    const { error: e } = await write;
    if (e) {
      console.error(`[program] ${label} failed`, e);
      setActionError(e.message);
    }
    await reload();
  }

  if (loading && !data) return <Loading />;
  if (!data?.program) {
    return (
      <Screen>
        <ErrorText>{error}</ErrorText>
        <Empty icon="search-x">Program not found, or you don&apos;t have access.</Empty>
      </Screen>
    );
  }
  const { program, workouts, entries, library } = data;

  /** Swaps two rows' positions (positions are renumbered from the current order first). */
  function move<T extends { id: string }>(table: 'workouts' | 'workout_exercises', rows: T[], index: number, by: -1 | 1) {
    const other = index + by;
    if (other < 0 || other >= rows.length) return;
    const order = rows.map((r) => r.id);
    [order[index], order[other]] = [order[other], order[index]];
    run(
      'reorder',
      Promise.all(order.map((rowId, position) => supabase.from(table).update({ position }).eq('id', rowId))).then(
        (results) => ({ error: results.find((r) => r.error)?.error ?? null }),
      ),
    );
  }

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Banner art="muse-plan" title={program.name} line="Add workouts, then the exercises in each one." />
      <ProgramDetails key={program.id + program.archived} program={program} onSaved={reload} />
      <ErrorText>{error ?? actionError}</ErrorText>

      {workouts.map((w, wi) => {
        const rows = entries.filter((e) => e.workout_id === w.id);
        return (
          <Card key={w.id}>
            <View style={styles.row}>
              <ThemedText type="subtitle" style={styles.flex} numberOfLines={1}>
                {w.name}
              </ThemedText>
              <IconButton icon="arrow-up" label="Move workout up" onPress={() => move('workouts', workouts, wi, -1)} />
              <IconButton icon="arrow-down" label="Move workout down" onPress={() => move('workouts', workouts, wi, 1)} />
              <IconButton
                icon="trash-2"
                label="Delete workout"
                onPress={() => run('delete workout', supabase.from('workouts').delete().eq('id', w.id))}
              />
            </View>
            {rows.map((e, ei) =>
              editing?.entry?.id === e.id ? (
                <EntryForm
                  key={e.id}
                  workoutId={w.id}
                  entry={e}
                  exercise={library.find((x) => x.id === e.exercise_id) ?? null}
                  measure={e.exercises.measure}
                  name={e.exercises.name}
                  position={e.position}
                  onDone={() => (setEditing(null), reload())}
                />
              ) : (
                <View key={e.id} style={styles.entry}>
                  <Pressable style={styles.flex} onPress={() => setEditing({ workoutId: w.id, entry: e, exercise: null })}>
                    <ThemedText type="smallBold">{e.exercises.name}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {formatTarget(e)}
                    </ThemedText>
                  </Pressable>
                  <IconButton icon="arrow-up" label="Move up" onPress={() => move('workout_exercises', rows, ei, -1)} />
                  <IconButton icon="arrow-down" label="Move down" onPress={() => move('workout_exercises', rows, ei, 1)} />
                  <IconButton
                    icon="x"
                    label="Remove exercise"
                    onPress={() => run('remove entry', supabase.from('workout_exercises').delete().eq('id', e.id))}
                  />
                </View>
              ),
            )}
            {editing?.workoutId === w.id && !editing.entry ? (
              editing.exercise ? (
                <EntryForm
                  workoutId={w.id}
                  entry={null}
                  exercise={editing.exercise}
                  measure={editing.exercise.measure}
                  name={editing.exercise.name}
                  position={rows.length ? Math.min(100, Math.max(...rows.map((r) => r.position)) + 1) : 0}
                  onDone={() => (setEditing(null), reload())}
                />
              ) : (
                <ExercisePicker
                  library={library}
                  onPick={(exercise) => setEditing({ workoutId: w.id, entry: null, exercise })}
                  onCancel={() => setEditing(null)}
                />
              )
            ) : (
              <Button
                title="Add exercise"
                icon="plus"
                variant="secondary"
                onPress={() => setEditing({ workoutId: w.id, entry: null, exercise: null })}
              />
            )}
          </Card>
        );
      })}

      <Card>
        <Field
          label="Add a workout"
          value={newWorkout}
          onChangeText={setNewWorkout}
          placeholder={`Day ${workouts.length + 1}`}
          maxLength={60}
        />
        <Button
          title="Add workout"
          icon="plus"
          onPress={() => {
            const name = newWorkout.trim() || `Day ${workouts.length + 1}`;
            setNewWorkout('');
            run(
              'add workout',
              supabase.from('workouts').insert({
                program_id: program.id,
                name,
                position: Math.min(100, workouts.length ? Math.max(...workouts.map((w) => w.position)) + 1 : 0),
              }),
            );
          }}
        />
      </Card>
    </Screen>
  );
}

function ProgramDetails({ program, onSaved }: { program: Program; onSaved: () => void }) {
  const [name, setName] = useState(program.name);
  const [description, setDescription] = useState(program.description ?? '');
  const [weeks, setWeeks] = useState<number | null>(program.weeks);
  const [access, setAccess] = useState(program.access);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(fields: Partial<Program>) {
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.from('programs').update(fields).eq('id', program.id);
    setBusy(false);
    if (e) {
      console.error('[program] save failed', e);
      return setError(e.message);
    }
    onSaved();
  }

  return (
    <Card>
      <View style={styles.row}>
        <ThemedText type="subtitle" style={styles.flex}>
          Program
        </ThemedText>
        {program.archived ? <Badge label="Archived" /> : null}
      </View>
      <Field label="Name" value={name} onChangeText={setName} maxLength={80} />
      <Field label="Description for the client" value={description} onChangeText={setDescription} multiline maxLength={1000} />
      <Heading>Length</Heading>
      <Chips options={WEEKS} value={weeks} onChange={(v) => setWeeks(v === weeks ? null : v)} />
      <AccessChips value={access} onChange={setAccess} />
      <ErrorText>{error}</ErrorText>
      <Button
        title="Save details"
        icon="check"
        busy={busy}
        onPress={() =>
          name.trim().length < 2
            ? setError('Give the program a name.')
            : save({ name: name.trim(), description: description.trim() || null, weeks, access })
        }
      />
      <Button
        title={program.archived ? 'Restore program' : 'Archive program'}
        icon={program.archived ? 'archive-restore' : 'archive'}
        variant="secondary"
        disabled={busy}
        onPress={() => save({ archived: !program.archived })}
      />
    </Card>
  );
}

function ExercisePicker({
  library,
  onPick,
  onCancel,
}: {
  library: Exercise[];
  onPick: (e: Exercise) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const [muscle, setMuscle] = useState<Muscle | 'all'>('all');
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const rows = library
    .filter((e) => (muscle === 'all' || e.muscles.includes(muscle)) && (!q || e.name.toLowerCase().includes(q)))
    .slice(0, 30);
  return (
    <View style={[styles.panel, { borderColor: theme.border }]}>
      <Field label="Find an exercise" value={search} onChangeText={setSearch} placeholder="Name" autoFocus />
      <Chips options={[{ value: 'all' as const, label: 'All' }, ...MUSCLES]} value={muscle} onChange={setMuscle} />
      {rows.length ? (
        rows.map((e) => (
          <Pressable key={e.id} accessibilityRole="button" onPress={() => onPick(e)} style={styles.pick}>
            <Icon name="plus" size={16} color={theme.tint} />
            <ThemedText type="small">{e.name}</ThemedText>
          </Pressable>
        ))
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          {library.length ? 'No exercises match.' : 'The library is empty: add exercises on the Programs tab first.'}
        </ThemedText>
      )}
      <Button title="Cancel" variant="secondary" onPress={onCancel} />
    </View>
  );
}

function EntryForm({
  workoutId,
  entry,
  exercise,
  measure,
  name,
  position,
  onDone,
}: {
  workoutId: string;
  entry: Entry | null;
  exercise: Exercise | null;
  measure: Exercise['measure'];
  name: string;
  position: number;
  onDone: () => void;
}) {
  const theme = useTheme();
  const [sets, setSets] = useState(entry?.sets ?? 3);
  const [reps, setReps] = useState<number>(entry?.reps ?? 10);
  const [repsMax, setRepsMax] = useState<number | null>(entry?.reps_max ?? null);
  const [seconds, setSeconds] = useState<number>(entry?.seconds ?? 30);
  const [effort, setEffort] = useState<Effort | null>(entry?.effort ?? null);
  const [load, setLoad] = useState(entry?.load_kg != null ? String(entry.load_kg) : '');
  const [rest, setRest] = useState<RestSeconds | null>(entry?.rest_seconds ?? 60);
  const [notes, setNotes] = useState(entry?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timed = (entry ? entry.seconds != null : measure === 'time');

  async function save() {
    const kg = load.trim() ? Number(load.replace(',', '.')) : null;
    if (kg != null && !(kg >= 0 && kg < 1000)) return setError('Load is kg, 0 to 999.9.');
    const fields = {
      sets,
      reps: timed ? null : reps,
      reps_max: timed || !repsMax || repsMax <= reps ? null : repsMax,
      seconds: timed ? seconds : null,
      effort,
      load_kg: kg == null ? null : Math.round(kg * 10) / 10,
      rest_seconds: rest,
      notes: notes.trim() || null,
    };
    setBusy(true);
    setError(null);
    const { error: e } = entry
      ? await supabase.from('workout_exercises').update(fields).eq('id', entry.id)
      : await supabase
          .from('workout_exercises')
          .insert({ ...fields, workout_id: workoutId, exercise_id: exercise?.id, position });
    setBusy(false);
    if (e) {
      console.error('[program] save entry failed', e);
      return setError(e.message);
    }
    onDone();
  }

  return (
    <View style={[styles.panel, { borderColor: theme.tint }]}>
      <ThemedText type="smallBold">{name}</ThemedText>
      <Heading>Sets</Heading>
      <Chips options={SETS} value={sets} onChange={setSets} />
      {timed ? (
        <>
          <Heading>Time per set</Heading>
          <Chips options={SECONDS} value={seconds} onChange={setSeconds} />
        </>
      ) : (
        <>
          <Heading>Reps</Heading>
          <Chips options={REPS} value={reps} onChange={setReps} />
          <Heading>Up to (a range, optional)</Heading>
          <Chips
            options={REPS.filter((o) => o.value > reps)}
            value={repsMax}
            onChange={(v) => setRepsMax(v === repsMax ? null : v)}
          />
        </>
      )}
      <Heading>Effort</Heading>
      <Chips options={EFFORTS} value={effort} onChange={(v) => setEffort(v === effort ? null : v)} />
      <Field label="Load (kg, optional)" value={load} onChangeText={setLoad} keyboardType="decimal-pad" maxLength={6} />
      <Heading>Rest between sets</Heading>
      <Chips options={REST} value={rest} onChange={(v) => setRest(v === rest ? null : v)} />
      <Field label="Notes (optional)" value={notes} onChangeText={setNotes} maxLength={300} />
      <ErrorText>{error}</ErrorText>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button title={entry ? 'Save' : 'Add to workout'} icon="check" onPress={save} busy={busy} />
        </View>
        <View style={styles.flex}>
          <Button title="Cancel" variant="secondary" onPress={onDone} disabled={busy} />
        </View>
      </View>
    </View>
  );
}

function IconButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={styles.iconButton}>
      <Icon name={icon} size={18} color={theme.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  entry: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, paddingVertical: Spacing.one },
  panel: { borderWidth: 1, borderRadius: 12, padding: Spacing.three, gap: Spacing.two },
  pick: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: 6 },
  iconButton: { padding: 6 },
});
