import { Image } from 'expo-image';
import { useEffect, type PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';

import { Art, type ArtName } from '@/components/art';
import { play, type Key } from '@/lib/motion';

type Move = {
  /** Height off the ground, as a share of the size (negative = up). */
  y?: readonly Key[];
  /** Height of the body: under 1 squashes, over 1 stretches. The width does the opposite, so she keeps her volume. */
  stretch?: readonly Key[];
  /** Lean, in degrees. */
  tilt?: readonly Key[];
  /** The waving arm, in degrees (cub-hello only). */
  arm?: readonly Key[];
};

// Squash before the jump and on landing: the wind-up and the settle are what make it look alive.
const HOP: Move = {
  y: [
    { at: 130, ms: 210, to: -0.13 },
    { at: 340, ms: 180, to: 0, ease: 'in' },
  ],
  stretch: [
    { at: 0, ms: 130, to: 0.9 },
    { at: 130, ms: 150, to: 1.06 },
    { at: 440, ms: 120, to: 0.92 },
    { at: 560, ms: 620, to: 1, ease: 'wobble' },
  ],
};
const LIFT: Move = {
  stretch: [
    { at: 0, ms: 260, to: 0.92, ease: 'soft' },
    { at: 260, ms: 240, to: 1.03 },
    { at: 620, ms: 260, to: 0.92, ease: 'soft' },
    { at: 880, ms: 240, to: 1.03 },
    { at: 1180, ms: 260, to: 1, ease: 'soft' },
  ],
};
const WAVE: Move = {
  tilt: [
    { at: 0, ms: 240, to: -3 },
    { at: 1050, ms: 320, to: 0, ease: 'soft' },
  ],
  arm: [
    { at: 60, ms: 200, to: 14, ease: 'soft' },
    { at: 260, ms: 200, to: -12, ease: 'soft' },
    { at: 460, ms: 200, to: 14, ease: 'soft' },
    { at: 660, ms: 200, to: -12, ease: 'soft' },
    { at: 860, ms: 320, to: 0, ease: 'pop' },
  ],
};
const BREATHE: Move = {
  stretch: [
    { at: 0, ms: 900, to: 1.035, ease: 'soft' },
    { at: 900, ms: 1000, to: 1, ease: 'soft' },
  ],
};
const NOD: Move = {
  tilt: [
    { at: 0, ms: 180, to: -4 },
    { at: 180, ms: 240, to: 4, ease: 'soft' },
    { at: 420, ms: 600, to: 0, ease: 'wobble' },
  ],
};

const MOVES: Partial<Record<ArtName, Move>> = {
  'cub-hello': WAVE,
  'cub-lift': LIFT,
  'cub-party': HOP,
  'cub-read': BREATHE,
  'cub-shoe': HOP,
  'cub-trophy': HOP,
  'cub-yoga': BREATHE,
  'phase-luteal': BREATHE,
  'phase-menstrual': BREATHE,
  'phase-ovulatory': HOP,
};

/** Runs a move once, `delay` ms after it appears; the style pivots on her feet. */
function useMove(move: Move, size: number, delay: number) {
  const reduce = useReducedMotion();
  const y = useSharedValue(0);
  const stretch = useSharedValue(1);
  const tilt = useSharedValue(0);
  const arm = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    play(y, move.y ?? [], delay);
    play(stretch, move.stretch ?? [], delay);
    play(tilt, move.tilt ?? [], delay);
    play(arm, move.arm ?? [], delay);
  }, [reduce, move, delay, y, stretch, tilt, arm]);
  const body = useAnimatedStyle(() => ({
    transform: [
      { translateY: y.get() * size },
      { rotate: `${tilt.get()}deg` },
      { scaleX: 1 + (1 - stretch.get()) * 0.6 },
      { scaleY: stretch.get() },
    ],
  }));
  const wave = useAnimatedStyle(() => ({ transform: [{ rotate: `${arm.get()}deg` }] }));
  return { body, wave };
}

/** The cub, doing her move once when she appears (still under Reduce Motion). Decorative. */
export function Cub({ name, size, delay = 250 }: { name: ArtName; size: number; delay?: number }) {
  const { body, wave } = useMove(MOVES[name] ?? NOD, size, delay);
  return (
    <Animated.View style={[styles.feet, body]}>
      <Art name={name} size={size} />
      {name === 'cub-hello' ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.shoulder, wave]}>
          <Art name="cub-hello-arm" size={size} />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

/** Rises into view from behind the bottom edge of its box, a little too far and back. */
export function PopUp({ children, height, delay = 0 }: PropsWithChildren<{ height: number; delay?: number }>) {
  const reduce = useReducedMotion();
  const y = useSharedValue(reduce ? 0 : 1);
  useEffect(() => {
    if (!reduce) play(y, [{ at: 0, ms: 420, to: 0, ease: 'pop' }], delay);
  }, [reduce, delay, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() * height }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** The welcome scene, full width, with the cub doing two reps; its foot is Brand.ink. */
export function Scene({ height }: { height: number }) {
  const { body } = useMove(LIFT, height, 600);
  // Two pictures with the same frame and crop, so she always lands on her spot.
  const layer = { contentFit: 'cover', contentPosition: 'bottom', alt: '' } as const;
  return (
    <View pointerEvents="none" style={{ width: '100%', height, marginBottom: -1 }}>
      <Image source={require('@/assets/art/scene.svg')} style={StyleSheet.absoluteFill} {...layer} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.sceneFeet, body]}>
        <Image source={require('@/assets/art/scene-cub.svg')} style={StyleSheet.absoluteFill} {...layer} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  feet: { transformOrigin: '50% 98%' },
  // Her shoulder in cub-hello.svg.
  shoulder: { transformOrigin: '65.5% 64%' },
  // Her feet in scene.svg, which is cropped from the top.
  sceneFeet: { transformOrigin: '50% 90%' },
});
