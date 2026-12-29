import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MoveStage } from '@/components/move-stage';
import { ThemedText } from '@/components/themed-text';
import { Button, Chips, Empty, Heading, Loading, Screen, Segmented } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { GOOD, useMoves } from '@/lib/moves';

/** One exercise in 3D: turn it, slow it down, pick a muscle, compare the right form with common mistakes. */
export default function MoveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { library, failed } = useMoves();
  const [muscle, setMuscle] = useState(0);
  const [mistake, setMistake] = useState<string | null>(null);
  const [wrong, setWrong] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [slow, setSlow] = useState(false);

  if (!library && !failed) return <Loading />;
  const move = library?.list.find((m) => m.id === id);
  if (!library || !move) {
    return (
      <Screen>
        <Empty icon="search-x">{failed ? 'The 3D moves can’t be loaded right now. Check your connection.' : 'This move isn’t in the 3D library.'}</Empty>
      </Screen>
    );
  }
  const focus = move.mistakes.find((m) => m.id === mistake) ?? null;

  return (
    <Screen>
      <ThemedText type="subtitle">{move.name}</ThemedText>
      <MoveStage
        library={library}
        move={move}
        form={focus && wrong ? focus.id : GOOD}
        focus={focus}
        muscle={muscle}
        onMuscle={(hit) => setMuscle(hit === muscle ? 0 : hit)}
        playing={playing}
        speed={slow ? 0.4 : 1}
        label={`${move.name}, ${focus && wrong ? `mistake: ${focus.label}` : 'done right'}`}
      />
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        Drag to turn. Tap a muscle to see it on its own.
      </ThemedText>
      {move.mistakes.length ? (
        <>
          <Heading>Common mistakes</Heading>
          <Chips
            options={move.mistakes.map((m) => ({ value: m.id, label: m.label }))}
            value={mistake}
            onChange={(next) => {
              const same = next === mistake;
              setMistake(same ? null : next);
              setWrong(!same);
            }}
          />
          {focus ? (
            <Segmented
              options={[
                { value: 'wrong', label: 'The mistake' },
                { value: 'right', label: 'Done right' },
              ]}
              value={wrong ? 'wrong' : 'right'}
              onChange={(v) => setWrong(v === 'wrong')}
            />
          ) : null}
        </>
      ) : null}
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button title={playing ? 'Pause' : 'Play'} icon={playing ? 'pause' : 'play'} variant="secondary" onPress={() => setPlaying(!playing)} />
        </View>
        <View style={styles.flex}>
          <Button title={slow ? 'Full speed' : 'Slow down'} icon={slow ? 'rabbit' : 'turtle'} variant="secondary" onPress={() => setSlow(!slow)} />
        </View>
      </View>
      <Heading>Working muscles</Heading>
      <Chips
        options={[{ value: 0, label: 'All' }, ...move.muscles.map((m, i) => ({ value: i + 1, label: m.name }))]}
        value={muscle}
        onChange={setMuscle}
      />
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        A general guide, not medical advice. What your coach tells you comes first.{'\n'}3D by TalktoFit and gym3d (MIT).
      </ThemedText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: Spacing.two },
  center: { textAlign: 'center' },
});
