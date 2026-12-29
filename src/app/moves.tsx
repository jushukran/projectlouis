import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BodyMap } from '@/components/body-map';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Chips, Empty, ErrorText, Field, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { labelsOf } from '@/lib/intake';
import { moveFor, useMoves, type Move } from '@/lib/moves';
import { EQUIPMENT, MUSCLES } from '@/lib/programs';
import { supabase } from '@/lib/supabase';
import type { Exercise, Muscle } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const PAGE = 25;

/** The team browses all 3D moves and adds the ones they coach to their exercise library. */
export default function MovesScreen() {
  const { library, failed } = useMoves();
  const [muscle, setMuscle] = useState<Muscle | 'all'>('all');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [adding, setAdding] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const { data, error, reload } = useLoad(async () => must(await supabase.from('exercises').select('name')) as Pick<Exercise, 'name'>[], []);

  async function add(move: Move) {
    setAdding(move.id);
    setAddError(null);
    // The name links the exercise to its move (moveFor).
    const { error: e } = await supabase
      .from('exercises')
      .insert({ name: move.name.slice(0, 80), muscles: move.groups, equipment: move.equipment, measure: move.measure });
    if (e) {
      console.error('[moves] add failed', e);
      setAddError(e.code === '23505' ? 'An exercise with that name is already in your library.' : e.message);
    }
    await reload();
    setAdding(null);
  }

  if (!library && !failed) return <Loading />;
  if (!library) {
    return (
      <Screen>
        <Empty icon="search-x">The 3D library can’t be loaded right now. Check your connection.</Empty>
      </Screen>
    );
  }
  const mine = new Set((data ?? []).map((e) => moveFor(library, e)?.id));
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = library.list.filter(
    (m) => (muscle === 'all' || m.groups.includes(muscle)) && words.every((w) => m.name.toLowerCase().includes(w)),
  );

  return (
    <Screen>
      <ThemedText type="small" themeColor="textSecondary">
        {library.list.length} moves. Watch any of them, and add the ones you coach to your library.
      </ThemedText>
      <Field label="Search" value={search} onChangeText={(t) => (setSearch(t), setLimit(PAGE))} placeholder="e.g. hip thrust" />
      <BodyMap value={muscle} onChange={(m) => (setMuscle(m), setLimit(PAGE))} />
      <Chips
        options={[{ value: 'all' as const, label: 'All' }, ...MUSCLES]}
        value={muscle}
        onChange={(m) => (setMuscle(m), setLimit(PAGE))}
      />
      <ErrorText>{addError ?? error}</ErrorText>
      {rows.slice(0, limit).map((m) => (
        <Card key={m.id}>
          <View style={styles.row}>
            <ThemedText type="smallBold" style={styles.flex}>
              {m.name}
            </ThemedText>
            {mine.has(m.id) ? <Badge label="In your library" tone="success" /> : null}
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {[...labelsOf(MUSCLES, m.groups), ...labelsOf(EQUIPMENT, m.equipment)].join(' · ')}
          </ThemedText>
          <View style={styles.row}>
            <View style={styles.flex}>
              <Button title="Watch" icon="rotate-3d" variant="secondary" onPress={() => router.push({ pathname: '/move/[id]', params: { id: m.id } })} />
            </View>
            {data && !mine.has(m.id) ? (
              <View style={styles.flex}>
                <Button title="Add" icon="plus" variant="secondary" busy={adding === m.id} disabled={!!adding} onPress={() => add(m)} />
              </View>
            ) : null}
          </View>
        </Card>
      ))}
      {rows.length > limit ? (
        <Button title={`Show more (${rows.length - limit})`} icon="chevron-down" variant="secondary" onPress={() => setLimit(limit + PAGE)} />
      ) : null}
      {rows.length ? null : <Empty icon="dumbbell">No moves match.</Empty>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
