import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Art } from '@/components/art';
import { Celebrate } from '@/components/celebrate';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Sheet } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ANIMALS, claimMilestones, MILESTONES, onProgress, pickAnimal, useParty, type AnimalState } from '@/lib/milestones';
import type { Animal, MilestoneKind } from '@/lib/types';

/** The client's own animal, or the invitation to pick one. */
export function AnimalCard({ state }: { state: AnimalState }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<Animal | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!state.available) return null;
  const mine = ANIMALS.find((a) => a.value === state.animal);

  async function pick(animal: Animal) {
    setSaving(animal);
    setError(null);
    try {
      await pickAnimal(animal);
      await state.reload();
      setOpen(false);
    } catch (e) {
      console.error('[animals] saving failed', e);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(null);
    }
  }

  return (
    <>
      <Card>
        <View style={styles.row}>
          {mine ? <Art name={`animal-${mine.value}`} size={64} /> : null}
          <View style={styles.flex}>
            <ThemedText type="smallBold">{mine ? `Your animal: ${mine.label}` : 'Pick your animal'}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {mine ? `${mine.line}. Cheering for you at every milestone.` : 'It cheers for you and shows up at every milestone.'}
            </ThemedText>
          </View>
        </View>
        <Button title={mine ? 'Change' : 'Choose'} icon="paw-print" variant={mine ? 'secondary' : 'primary'} onPress={() => setOpen(true)} />
      </Card>
      <Sheet visible={open} onClose={() => setOpen(false)} title="Pick your animal">
        <ErrorText>{error}</ErrorText>
        <View style={styles.grid} accessibilityRole="radiogroup">
          {ANIMALS.map((a) => {
            const on = (saving ?? state.animal) === a.value;
            return (
              <Pressable
                key={a.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, busy: saving === a.value }}
                aria-checked={on}
                accessibilityLabel={`${a.label}. ${a.line}`}
                disabled={!!saving}
                onPress={() => pick(a.value)}
                style={[styles.choice, { borderColor: on ? theme.primary : theme.border, backgroundColor: on ? theme.tintSoft : theme.glass }]}>
                <Art name={`animal-${a.value}`} size={92} />
                <ThemedText type="smallBold">{a.label}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
                  {a.line}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </>
  );
}

/** The collection: earned ones in colour (tap to see the card again), the rest faded as something to go for. */
export function MilestoneCard({ state, earnedOnly }: { state: AnimalState; earnedOnly?: boolean }) {
  const [shown, setShown] = useState<MilestoneKind | null>(null);
  const earned = new Set(state.earned);
  const rows = earnedOnly ? MILESTONES.filter((m) => earned.has(m.kind)) : MILESTONES;
  if (!state.available || !rows.length) return null;
  return (
    <Card>
      <View style={styles.row}>
        <ThemedText type="smallBold" style={styles.flex}>
          Milestones
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {earned.size} of {MILESTONES.length}
        </ThemedText>
      </View>
      <View style={styles.tiles}>
        {rows.map((m) => {
          const done = earned.has(m.kind);
          return (
            <Pressable
              key={m.kind}
              accessibilityRole="button"
              accessibilityLabel={`${m.tag}, ${done ? 'reached' : 'not yet'}`}
              disabled={!done}
              onPress={() => setShown(m.kind)}
              style={styles.tile}>
              <View style={done ? undefined : styles.faded}>
                <Art name={`animal-${m.animal}`} size={60} />
              </View>
              <ThemedText type="small" themeColor={done ? 'text' : 'textSecondary'} style={styles.center}>
                {m.tag}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
      <Party kind={shown} cheer={state.animal} onDone={() => setShown(null)} />
    </Card>
  );
}

/** On the client's home: looks for new milestones when it opens, on coming back to it, and after something was saved. */
export function MilestoneParty({ state }: { state: AnimalState }) {
  const { available, reload } = state;
  const { party, celebrate, end } = useParty();
  useFocusEffect(
    useCallback(() => {
      if (!available) return;
      let on = true;
      const look = () =>
        claimMilestones().then(
          (fresh) => {
            if (!on || !fresh.length) return;
            celebrate(fresh);
            void reload();
          },
          (e) => console.warn('[milestones] checking failed', e),
        );
      void look();
      const stop = onProgress(look);
      return () => {
        on = false;
        stop();
      };
    }, [available, reload, celebrate]),
  );
  return <Party kind={party?.kind ?? null} more={party?.more} cheer={state.animal} onDone={end} />;
}

function Party({ kind, more = 0, cheer, onDone }: { kind: MilestoneKind | null; more?: number; cheer: Animal | null; onDone: () => void }) {
  const m = MILESTONES.find((x) => x.kind === kind);
  return (
    <Celebrate
      visible={!!m}
      art={m ? `animal-${m.animal}` : undefined}
      // The client's own animal cheers beside it, unless it is the star already.
      cheer={cheer && cheer !== m?.animal ? `animal-${cheer}` : null}
      tag={m?.tag}
      title={m?.title ?? ''}
      line={`${m?.line ?? ''}${more ? ` And ${more} more in your collection.` : ''}`}
      onDone={onDone}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  center: { textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  choice: { flexGrow: 1, flexBasis: '45%', alignItems: 'center', gap: 2, padding: Spacing.two, borderRadius: Radius.md, borderWidth: 1.5 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.three },
  tile: { width: '33.33%', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  faded: { opacity: 0.28 },
});
