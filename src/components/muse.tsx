import { Image } from 'expo-image';
import { useEffect, type PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';

import { Art, type ArtName } from '@/components/art';
import { Brand } from '@/constants/theme';
import { play } from '@/lib/motion';

/** The Muse: one slow breath when she appears (still under Reduce Motion). Decorative. */
export function Muse({ name, size, delay = 250 }: { name: ArtName; size: number; delay?: number }) {
  const reduce = useReducedMotion();
  const breath = useSharedValue(1);
  useEffect(() => {
    if (reduce) return;
    const keys = [
      { at: 0, ms: 1100, to: 1.03, ease: 'soft' },
      { at: 1100, ms: 1300, to: 1, ease: 'soft' },
    ] as const;
    play(breath, keys, delay);
  }, [reduce, delay, breath]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: breath.get() }] }));
  return (
    <Animated.View style={style}>
      <Art name={name} size={size} />
    </Animated.View>
  );
}

/** Rises into view from behind the bottom edge of its box. */
export function PopUp({ children, height, delay = 0 }: PropsWithChildren<{ height: number; delay?: number }>) {
  const reduce = useReducedMotion();
  const y = useSharedValue(reduce ? 0 : 1);
  useEffect(() => {
    if (!reduce) play(y, [{ at: 0, ms: 620, to: 0 }], delay);
  }, [reduce, delay, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() * height }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** The welcome portrait, full width, fading into Brand.ink at its foot. */
export function Portrait({ height }: { height: number }) {
  return (
    <View pointerEvents="none" style={{ width: '100%', height, backgroundColor: Brand.ink }}>
      <Image
        source={require('@/assets/art/welcome.webp')}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        contentPosition={{ left: '50%', top: '12%' }}
        alt=""
      />
      <View style={[StyleSheet.absoluteFill, styles.fade]} />
    </View>
  );
}

const styles = StyleSheet.create({
  fade: { backgroundImage: `linear-gradient(180deg, ${Brand.ink}00 58%, ${Brand.ink} 100%)` },
});
