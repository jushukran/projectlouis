import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Celebrate } from '@/components/celebrate';
import { Avatar } from '@/components/portrait';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { MUSE_LOOK, type Look } from '@/lib/look';
import { claimMilestones, MILESTONES, onProgress, type AvatarState } from '@/lib/milestones';
import type { MilestoneKind } from '@/lib/types';

/** The collection: earned ones in colour (tap to see the card again), the rest faded as something to go for. */
export function MilestoneCard({ state, earnedOnly }: { state: AvatarState; earnedOnly?: boolean }) {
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
                <Avatar look={state.look ?? MUSE_LOOK} animal={m.animal} size={72} />
              </View>
              <ThemedText type="small" themeColor={done ? 'text' : 'textSecondary'} style={styles.center}>
                {m.tag}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
      <Party kind={shown} look={state.look} onDone={() => setShown(null)} />
    </Card>
  );
}

/** On the client's home: looks for new milestones when it opens, on coming back to it, and after something was saved. */
export function MilestoneParty({ state }: { state: AvatarState }) {
  const { available, reload } = state;
  const [party, setParty] = useState<{ kind: MilestoneKind; more: number } | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!available) return;
      let on = true;
      const look = () =>
        claimMilestones().then(
          (fresh) => {
            const best = fresh.at(-1);
            if (!on || !best) return;
            setParty({ kind: best.kind, more: fresh.length - 1 });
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
    }, [available, reload]),
  );
  return <Party kind={party?.kind ?? null} more={party?.more} look={state.look} onDone={() => setParty(null)} />;
}

function Party({ kind, more = 0, look, onDone }: { kind: MilestoneKind | null; more?: number; look: Look | null; onDone: () => void }) {
  const m = MILESTONES.find((x) => x.kind === kind);
  return (
    <Celebrate
      visible={!!m}
      picture={m ? <Avatar look={look ?? MUSE_LOOK} animal={m.animal} size={196} /> : undefined}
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
  tiles: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.three },
  tile: { width: '33.33%', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  faded: { opacity: 0.28 },
});
