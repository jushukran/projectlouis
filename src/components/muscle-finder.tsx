import { router } from 'expo-router';
import { useState } from 'react';
import { Linking } from 'react-native';

import { BodyMap } from '@/components/body-map';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chips, Empty, ErrorText, Heading, Loading, Segmented } from '@/components/ui';
import { labelOf } from '@/lib/cycle';
import { labelsOf } from '@/lib/intake';
import { moveFor, useMoves } from '@/lib/moves';
import { EQUIPMENT, fitsKit, KITS, MUSCLES, type Kit } from '@/lib/programs';
import { supabase } from '@/lib/supabase';
import type { Exercise, Muscle } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

/** Tap a muscle, get the exercises for it. RLS decides which: a client sees those of their program and past workouts. */
export function MuscleFinder() {
  const [muscle, setMuscle] = useState<Muscle>('core');
  const [kit, setKit] = useState<Kit>('any');
  const { library } = useMoves();
  const { data, error, loading } = useLoad(
    async () => must(await supabase.from('exercises').select('*').eq('archived', false).order('name')) as Exercise[],
    [],
  );
  const forMuscle = (data ?? []).filter((e) => e.muscles.includes(muscle));
  const rows = forMuscle.filter((e) => fitsKit(e.equipment, kit));

  return (
    <>
      <BodyMap value={muscle} onChange={setMuscle} />
      <Chips options={MUSCLES} value={muscle} onChange={setMuscle} />
      <Segmented options={KITS} value={kit} onChange={setKit} />
      <Heading>{labelOf(MUSCLES, muscle)}</Heading>
      <ErrorText>{error}</ErrorText>
      {loading && !data ? (
        <Loading />
      ) : rows.length ? (
        rows.map((e) => {
          const move = moveFor(library, e);
          return (
          <Card key={e.id}>
            <ThemedText type="smallBold">{e.name}</ThemedText>
            {e.equipment.length ? (
              <ThemedText type="small" themeColor="textSecondary">
                {labelsOf(EQUIPMENT, e.equipment).join(' · ')}
              </ThemedText>
            ) : null}
            {e.cues ? <ThemedText type="small">{e.cues}</ThemedText> : null}
            {move ? (
        <Button title="See the move" icon="rotate-3d" variant="secondary" onPress={() => router.push({ pathname: '/move/[id]', params: { id: move.id } })} />
      ) : null}
            {e.video_url ? <Button title="Watch demo" icon="play" variant="secondary" onPress={() => Linking.openURL(e.video_url!)} /> : null}
          </Card>
          );
        })
      ) : error ? null : (
        <Empty icon="dumbbell">
          {forMuscle.length ? 'Nothing here with that equipment. Try another option.' : 'Your program has no exercises for this muscle yet.'}
        </Empty>
      )}
    </>
  );
}
