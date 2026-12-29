import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

// Illustrations, drawn by scripts/draw-art.py: edit the script and run it again, not the files.
const ART = {
  'cub-camera': require('@/assets/art/cub-camera.svg'),
  'cub-chart': require('@/assets/art/cub-chart.svg'),
  'cub-chat': require('@/assets/art/cub-chat.svg'),
  'cub-crew': require('@/assets/art/cub-crew.svg'),
  'cub-date': require('@/assets/art/cub-date.svg'),
  'cub-hello': require('@/assets/art/cub-hello.svg'),
  'cub-hello-arm': require('@/assets/art/cub-hello-arm.svg'),
  'cub-lift': require('@/assets/art/cub-lift.svg'),
  'cub-party': require('@/assets/art/cub-party.svg'),
  'cub-peek': require('@/assets/art/cub-peek.svg'),
  'cub-plan': require('@/assets/art/cub-plan.svg'),
  'cub-read': require('@/assets/art/cub-read.svg'),
  'cub-search': require('@/assets/art/cub-search.svg'),
  'cub-shoe': require('@/assets/art/cub-shoe.svg'),
  'cub-shop': require('@/assets/art/cub-shop.svg'),
  'cub-tape': require('@/assets/art/cub-tape.svg'),
  'cub-target': require('@/assets/art/cub-target.svg'),
  'cub-trophy': require('@/assets/art/cub-trophy.svg'),
  'cub-yoga': require('@/assets/art/cub-yoga.svg'),
  heart: require('@/assets/art/heart.svg'),
  'icon-calendar': require('@/assets/art/icon-calendar.svg'),
  'icon-cycle': require('@/assets/art/icon-cycle.svg'),
  'icon-dumbbell': require('@/assets/art/icon-dumbbell.svg'),
  'icon-food': require('@/assets/art/icon-food.svg'),
  'phase-follicular': require('@/assets/art/phase-follicular.svg'),
  'phase-luteal': require('@/assets/art/phase-luteal.svg'),
  'phase-menstrual': require('@/assets/art/phase-menstrual.svg'),
  'phase-ovulatory': require('@/assets/art/phase-ovulatory.svg'),
} as const;
export type ArtName = keyof typeof ART;

const PRINT = {
  rose: require('@/assets/art/print-rose.svg'),
  night: require('@/assets/art/print-night.svg'),
  soft: require('@/assets/art/print-soft.svg'),
} as const;

/** An illustration (decorative: the text beside it carries the meaning). */
export function Art({ name, size = 48, ratio = 1 }: { name: ArtName; size?: number; ratio?: number }) {
  return <Image source={ART[name]} style={{ width: size, height: size / ratio }} contentFit="contain" alt="" />;
}

/**
 * Leopard print filling its parent. `rose` is a solid swatch for trims, never behind text; `night` (tone on
 * tone, for Brand.ink) and `soft` (very faint, for page backgrounds) may sit behind it.
 */
export function Print({ name, opacity = 1 }: { name: keyof typeof PRINT; opacity?: number }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]}>
      <Image source={PRINT[name]} style={StyleSheet.absoluteFill} contentFit="cover" alt="" />
    </View>
  );
}
