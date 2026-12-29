import { useEffect } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { Art, type ArtName } from '@/components/art';
import { Muse } from '@/components/muse';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { play } from '@/lib/motion';

// A fan over her head, so nothing crosses the text below.
const SPARKS = Array.from({ length: 12 }, (_, i) => ({
  angle: Math.PI * (1 + i / 11),
  far: i % 2 ? 135 : 170,
  size: i % 3 ? 16 : 24,
  start: (i % 4) * 0.06,
}));

/** One spark of the burst. All of them read the same clock, each a little later than the last. */
function Spark({ clock, angle, far, size, start }: { clock: SharedValue<number> } & (typeof SPARKS)[number]) {
  const style = useAnimatedStyle(() => {
    const t = Math.min(1, Math.max(0, (clock.get() - start) / 0.8));
    return {
      opacity: interpolate(t, [0, 0.1, 0.65, 1], [0, 1, 1, 0]),
      transform: [
        { translateX: Math.cos(angle) * far * t },
        { translateY: Math.sin(angle) * far * t + 24 * t * t },
        { scale: interpolate(t, [0, 0.3, 1], [0.3, 1, 0.7]) },
      ],
    };
  });
  return (
    <Animated.View style={[styles.spark, style]}>
      <Art name="spark" size={size} />
    </Animated.View>
  );
}

/** A finished thing worth a cheer: a picture (the Muse with a trophy) in a burst of gold. `cheer` is a
 * small second one beside it, `tag` a line above the title. Stays until the button (or Android back). */
type Cheer = { title: string; line: string; onDone: () => void; art?: ArtName; cheer?: ArtName | null; tag?: string };

export function Celebrate({ visible, ...party }: Cheer & { visible: boolean }) {
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={party.onDone}>
      <View style={styles.overlay}>{visible ? <Party {...party} /> : null}</View>
    </Modal>
  );
}

function Party({ title, line, onDone, art = 'muse-trophy', cheer, tag }: Cheer) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const clock = useSharedValue(0);
  useEffect(() => {
    if (!reduce) play(clock, [{ at: 0, ms: 1300, to: 1 }], 380);
  }, [reduce, clock]);
  return (
    <View accessibilityViewIsModal style={[styles.party, { backgroundColor: theme.background, borderColor: theme.glassEdge }]}>
      <View style={styles.stage}>
        {reduce ? null : SPARKS.map((s, i) => <Spark key={i} clock={clock} {...s} />)}
        <Muse name={art} size={190} delay={200} />
        {cheer ? (
          <View style={styles.cheer}>
            <Muse name={cheer} size={72} delay={700} />
          </View>
        ) : null}
      </View>
      {tag ? (
        <ThemedText type="smallBold" themeColor="tint" style={styles.centre}>
          {tag}
        </ThemedText>
      ) : null}
      <ThemedText type="subtitle" style={styles.centre}>
        {title}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary" style={styles.centre}>
        {line}
      </ThemedText>
      <Button title="Done" icon="check" onPress={onDone} />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four, backgroundColor: 'rgba(23, 12, 12, 0.6)' },
  party: { width: '100%', maxWidth: 360, borderRadius: Radius.lg + 6, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.four, gap: 10 },
  stage: { height: 200, alignItems: 'center', justifyContent: 'flex-end' },
  cheer: { position: 'absolute', bottom: -6, right: 24 },
  spark: { position: 'absolute', bottom: 90 },
  centre: { textAlign: 'center' },
});
