import { useEffect } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { Art, Print } from '@/components/art';
import { Cub } from '@/components/cub';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { play } from '@/lib/motion';

// A fan over her head, so nothing crosses the text below.
const HEARTS = Array.from({ length: 12 }, (_, i) => ({
  angle: Math.PI * (1 + i / 11),
  far: i % 2 ? 135 : 170,
  size: i % 3 ? 16 : 24,
  start: (i % 4) * 0.06,
}));

/** One heart of the burst. All of them read the same clock, each a little later than the last. */
function Heart({ clock, angle, far, size, start }: { clock: SharedValue<number> } & (typeof HEARTS)[number]) {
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
    <Animated.View style={[styles.heart, style]}>
      <Art name="heart" size={size} />
    </Animated.View>
  );
}

/** A finished thing worth a cheer: the cub jumps in a burst of hearts. Stays until the button (or Android back). */
export function Celebrate({ visible, title, line, onDone }: { visible: boolean; title: string; line: string; onDone: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onDone}>
      <View style={styles.overlay}>{visible ? <Party title={title} line={line} onDone={onDone} /> : null}</View>
    </Modal>
  );
}

function Party({ title, line, onDone }: { title: string; line: string; onDone: () => void }) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const clock = useSharedValue(0);
  useEffect(() => {
    if (!reduce) play(clock, [{ at: 0, ms: 1300, to: 1 }], 380);
  }, [reduce, clock]);
  return (
    <View accessibilityViewIsModal style={[styles.party, { backgroundColor: theme.background, borderColor: theme.glassEdge }]}>
      <View style={styles.stage}>
        <View style={styles.spot}>
          <Print name="rose" />
        </View>
        {reduce ? null : HEARTS.map((h, i) => <Heart key={i} clock={clock} {...h} />)}
        <Cub name="cub-trophy" size={170} delay={200} />
      </View>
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
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four, backgroundColor: 'rgba(10, 25, 21, 0.55)' },
  party: { width: '100%', maxWidth: 360, borderRadius: Radius.lg + 6, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.four, gap: 10 },
  stage: { height: 200, alignItems: 'center', justifyContent: 'flex-end' },
  spot: { position: 'absolute', width: 190, height: 190, borderRadius: 95, bottom: 0, overflow: 'hidden' },
  heart: { position: 'absolute', bottom: 90 },
  centre: { textAlign: 'center' },
});
