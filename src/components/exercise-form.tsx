import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, ErrorText, Field, Heading, MultiChips, Segmented } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { EQUIPMENT, MEASURES, MUSCLES } from '@/lib/programs';
import { supabase } from '@/lib/supabase';
import type { Equipment, Exercise, Measure, Muscle } from '@/lib/types';

const HTTPS = /^https:\/\/\S+$/;

/** Add or edit one library exercise (team; RLS team_all). Archive instead of delete: logs keep pointing at it. */
export function ExerciseForm({ exercise, onDone }: { exercise: Exercise | null; onDone: () => void }) {
  const [name, setName] = useState(exercise?.name ?? '');
  const [muscles, setMuscles] = useState<Muscle[]>(exercise?.muscles ?? []);
  const [equipment, setEquipment] = useState<Equipment[]>(exercise?.equipment ?? []);
  const [measure, setMeasure] = useState<Measure>(exercise?.measure ?? 'reps');
  const [cues, setCues] = useState(exercise?.cues ?? '');
  const [video, setVideo] = useState(exercise?.video_url ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function write(fields: Partial<Exercise>) {
    setBusy(true);
    setError(null);
    const { error: e } = exercise
      ? await supabase.from('exercises').update(fields).eq('id', exercise.id)
      : await supabase.from('exercises').insert(fields);
    setBusy(false);
    if (e) {
      console.error('[exercise] save failed', e);
      setError(e.code === '23505' ? 'An exercise with that name is already in your library.' : e.message);
      return;
    }
    onDone();
  }

  function save() {
    const url = video.trim();
    if (name.trim().length < 2) return setError('Give the exercise a name.');
    if (url && !HTTPS.test(url)) return setError('The video link must start with https://');
    write({
      name: name.trim(),
      muscles,
      equipment,
      measure,
      cues: cues.trim() || null,
      video_url: url || null,
    });
  }

  return (
    <Card>
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Goblet squat" maxLength={80} />
      <Heading>Muscle groups</Heading>
      <MultiChips options={MUSCLES} value={muscles} onChange={setMuscles} />
      <Heading>Equipment</Heading>
      <MultiChips options={EQUIPMENT} value={equipment} onChange={setEquipment} />
      <Heading>Measured in</Heading>
      <Segmented options={MEASURES} value={measure} onChange={setMeasure} />
      <Field label="Coaching cues" value={cues} onChangeText={setCues} multiline maxLength={600} />
      <Field
        label="Demo video link (optional)"
        value={video}
        onChangeText={setVideo}
        placeholder="https://…"
        autoCapitalize="none"
        keyboardType="url"
        maxLength={500}
      />
      <ErrorText>{error}</ErrorText>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button title="Save" icon="check" onPress={save} busy={busy} />
        </View>
        <View style={styles.flex}>
          <Button title="Cancel" variant="secondary" onPress={onDone} disabled={busy} />
        </View>
      </View>
      {exercise ? (
        <Button
          title={exercise.archived ? 'Restore to the library' : 'Archive'}
          icon={exercise.archived ? 'archive-restore' : 'archive'}
          variant="secondary"
          onPress={() => write({ archived: !exercise.archived })}
          disabled={busy}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: Spacing.two },
});
