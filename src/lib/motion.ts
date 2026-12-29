import { Easing, FadeInDown, withDelay, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

/**
 * The app's motion rules, on top of Reanimated. Move only transform and opacity (never size, blur or shadow), play once
 * instead of looping, and start from the finished state under Reduce Motion (see useReducedMotion at each call).
 */

/** Touch: presses, chips, tabs. */
export const SPRING = { damping: 16, stiffness: 320, mass: 0.6 };

/** `pop` overshoots and comes back, `wobble` rings before it rests, `in` is a fall, `soft` is breathing. */
export const EASE = {
  out: Easing.out(Easing.cubic),
  in: Easing.in(Easing.quad),
  soft: Easing.inOut(Easing.sin),
  pop: Easing.out(Easing.back(1.7)),
  wobble: Easing.out(Easing.elastic(1.1)),
};

/** One step of a track: `at` is ms from the start of the whole timeline, so tracks can overlap. */
export type Key = { at: number; ms: number; to: number; ease?: keyof typeof EASE };

/** Plays one value's steps. Values started together share a clock: that is a timeline. */
export function play(value: SharedValue<number>, keys: readonly Key[], delay = 0) {
  if (!keys.length) return;
  let clock = 0;
  const steps = keys.map((k) => {
    const wait = Math.max(0, k.at - clock);
    clock = k.at + k.ms;
    return withDelay(wait, withTiming(k.to, { duration: k.ms, easing: EASE[k.ease ?? 'out'] }));
  });
  value.set(withDelay(delay, withSequence(...steps)));
}

/** A quick bump up and back, for something just selected. */
export function bump(value: SharedValue<number>, to: number) {
  value.set(withSequence(withSpring(to, SPRING), withSpring(1, SPRING)));
}

/** Things that appear. In a list pass the index: they follow each other, and a long list never waits over 300 ms. */
export function enter(index = 0) {
  return FadeInDown.duration(260).delay(Math.min(index * 60, 300)).easing(EASE.out);
}
