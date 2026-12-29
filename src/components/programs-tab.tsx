import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BodyMap } from '@/components/body-map';
import { TeamChallenges } from '@/components/challenges-view';
import { ExerciseForm } from '@/components/exercise-form';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Chips, Empty, ErrorText, Field, Loading, Notice, Segmented, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { labelsOf } from '@/lib/intake';
import { moveFor, useMoves } from '@/lib/moves';
import { EQUIPMENT, MUSCLES, PROGRAM_REFUSAL } from '@/lib/programs';
import { supabase } from '@/lib/supabase';
import type { Exercise, Muscle, Program } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

type View_ = 'programs' | 'exercises' | 'challenges';

/** The team's training content: programs (→ /program/[id] builder), the exercise library and group challenges. */
export function ProgramsTab() {
  const [view, setView] = useState<View_>('programs');
  return (
    <>
      <Segmented
        options={[
          { value: 'programs', label: 'Programs' },
          { value: 'exercises', label: 'Exercises' },
          { value: 'challenges', label: 'Challenges' },
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'programs' ? <ProgramList /> : view === 'exercises' ? <ExerciseLibrary /> : <TeamChallenges />}
    </>
  );
}

type ProgramRow = Program & { workouts: { count: number }[]; program_assignments: { ended_at: string | null }[] };

function ProgramList() {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const { data, error, loading } = useLoad(
    async () =>
      must(
        await supabase
          .from('programs')
          .select('*, workouts(count), program_assignments(ended_at)')
          .order('archived')
          .order('created_at', { ascending: false }),
      ) as ProgramRow[],
    [],
  );

  async function create() {
    if (name.trim().length < 2) return setCreateError('Give the program a name.');
    setBusy(true);
    setCreateError(null);
    const { data: row, error: e } = await supabase.from('programs').insert({ name: name.trim() }).select('id').single();
    setBusy(false);
    if (e) {
      console.error('[programs] create failed', e);
      return setCreateError(e.message);
    }
    setName('');
    router.push({ pathname: '/program/[id]', params: { id: row.id } });
  }

  if (loading && !data) return <Loading />;
  return (
    <>
      <Card>
        <Field label="New program" value={name} onChangeText={setName} placeholder="e.g. Strong start, 6 weeks" maxLength={80} />
        <ErrorText>{createError}</ErrorText>
        <Button title="Create and build" icon="plus" onPress={create} busy={busy} />
      </Card>
      <ErrorText>{error}</ErrorText>
      {data?.length ? (
        data.map((p) => {
          const active = p.program_assignments.filter((a) => !a.ended_at).length;
          const workouts = p.workouts[0]?.count ?? 0;
          return (
            <Card key={p.id} onPress={() => router.push({ pathname: '/program/[id]', params: { id: p.id } })}>
              <View style={styles.row}>
                <ThemedText type="smallBold" style={styles.flex} numberOfLines={1}>
                  {p.name}
                </ThemedText>
                {p.archived ? <Badge label="Archived" /> : null}
                {active ? <Badge label={`${active} client${active === 1 ? '' : 's'}`} tone="info" /> : null}
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {[`${workouts} workout${workouts === 1 ? '' : 's'}`, p.weeks ? `${p.weeks} weeks` : null].filter(Boolean).join(' · ')}
              </ThemedText>
            </Card>
          );
        })
      ) : (
        <Empty icon="clipboard-list">No programs yet. Create one above, then add workouts and exercises.</Empty>
      )}
    </>
  );
}

function ExerciseLibrary() {
  const { role } = useAuth();
  const { library } = useMoves();
  const [muscle, setMuscle] = useState<Muscle | 'all'>('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Exercise | 'new' | null>(null);
  const [seedNote, setSeedNote] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const { data, error, loading, reload } = useLoad(
    async () => must(await supabase.from('exercises').select('*').order('archived').order('name')) as Exercise[],
    [],
  );

  async function seed() {
    setSeeding(true);
    const { data: res, error: e } = await supabase.rpc('seed_exercises');
    setSeeding(false);
    if (e) {
      console.error('[exercises] seed failed', e);
      return setSeedNote(e.message);
    }
    setSeedNote(res.ok ? `Added ${res.added} exercises.` : (PROGRAM_REFUSAL[res.reason] ?? res.reason));
    await reload();
  }

  if (loading && !data) return <Loading />;
  const editingMove = editing && editing !== 'new' ? moveFor(library, editing) : null;
  const q = search.trim().toLowerCase();
  const rows = (data ?? []).filter(
    (e) => (muscle === 'all' || e.muscles.includes(muscle)) && (!q || e.name.toLowerCase().includes(q)),
  );

  return (
    <>
      <Sheet visible={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'New exercise' : 'Edit exercise'}>
        {editingMove ? (
          <Button
            title="See the move"
            icon="rotate-3d"
            variant="secondary"
            onPress={() => {
              setEditing(null);
              router.push({ pathname: '/move/[id]', params: { id: editingMove.id } });
            }}
          />
        ) : null}
        {editing ? (
          <ExerciseForm exercise={editing === 'new' ? null : editing} onDone={() => (setEditing(null), reload())} />
        ) : null}
      </Sheet>
      <Button title="New exercise" icon="plus" onPress={() => setEditing('new')} />
      {library ? (
        <Button title={`Browse ${library.list.length} moves in 3D`} icon="rotate-3d" variant="accent" onPress={() => router.push('/moves')} />
      ) : null}
      {role === 'owner' ? (
        <Button title="Add the starter library" icon="library" variant="secondary" onPress={seed} busy={seeding} />
      ) : null}
      <Notice tone="success">{seedNote}</Notice>
      <Field label="Search" value={search} onChangeText={setSearch} placeholder="Exercise name" />
      <BodyMap value={muscle} onChange={setMuscle} />
      <Chips options={[{ value: 'all' as const, label: 'All' }, ...MUSCLES]} value={muscle} onChange={setMuscle} />
      <ErrorText>{error}</ErrorText>
      {rows.length ? (
        rows.map((e) => (
          <Card key={e.id} onPress={() => setEditing(e)}>
            <View style={styles.row}>
              <ThemedText type="smallBold" style={styles.flex} numberOfLines={1}>
                {e.name}
              </ThemedText>
              {moveFor(library, e) ? <Badge label="3D" tone="success" /> : null}
              {e.video_url ? <Badge label="Video" tone="info" /> : null}
              {e.archived ? <Badge label="Archived" /> : null}
            </View>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {[...labelsOf(MUSCLES, e.muscles), ...labelsOf(EQUIPMENT, e.equipment)].join(' · ') || 'No tags'}
            </ThemedText>
          </Card>
        ))
      ) : (
        <Empty icon="dumbbell">
          {data?.length ? 'No exercises match.' : 'Your library is empty. Add exercises, or the starter library.'}
        </Empty>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
