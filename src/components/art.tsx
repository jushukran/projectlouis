import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

// Illustrations, drawn by scripts/draw-art.py: edit the script and run it again (see its header), not the files.
const ART = {
  'animal-cheetah': require('@/assets/art/animal-cheetah.webp'),
  'animal-dolphin': require('@/assets/art/animal-dolphin.webp'),
  'animal-elephant': require('@/assets/art/animal-elephant.webp'),
  'animal-hare': require('@/assets/art/animal-hare.webp'),
  'animal-lioness': require('@/assets/art/animal-lioness.webp'),
  'animal-owl': require('@/assets/art/animal-owl.webp'),
  'animal-turtle': require('@/assets/art/animal-turtle.webp'),
  'animal-wolf': require('@/assets/art/animal-wolf.webp'),
  'icon-calendar': require('@/assets/art/icon-calendar.webp'),
  'icon-cycle': require('@/assets/art/icon-cycle.webp'),
  'icon-dumbbell': require('@/assets/art/icon-dumbbell.webp'),
  'icon-food': require('@/assets/art/icon-food.webp'),
  'muse-camera': require('@/assets/art/muse-camera.webp'),
  'muse-chart': require('@/assets/art/muse-chart.webp'),
  'muse-chat': require('@/assets/art/muse-chat.webp'),
  'muse-crew': require('@/assets/art/muse-crew.webp'),
  'muse-date': require('@/assets/art/muse-date.webp'),
  'muse-hello': require('@/assets/art/muse-hello.webp'),
  'muse-lift': require('@/assets/art/muse-lift.webp'),
  'muse-party': require('@/assets/art/muse-party.webp'),
  'muse-peek': require('@/assets/art/muse-peek.webp'),
  'muse-plan': require('@/assets/art/muse-plan.webp'),
  'muse-read': require('@/assets/art/muse-read.webp'),
  'muse-search': require('@/assets/art/muse-search.webp'),
  'muse-shoe': require('@/assets/art/muse-shoe.webp'),
  'muse-shop': require('@/assets/art/muse-shop.webp'),
  'muse-strong': require('@/assets/art/muse-strong.webp'),
  'muse-tape': require('@/assets/art/muse-tape.webp'),
  'muse-target': require('@/assets/art/muse-target.webp'),
  'muse-trophy': require('@/assets/art/muse-trophy.webp'),
  'muse-yoga': require('@/assets/art/muse-yoga.webp'),
  'phase-follicular': require('@/assets/art/phase-follicular.webp'),
  'phase-luteal': require('@/assets/art/phase-luteal.webp'),
  'phase-menstrual': require('@/assets/art/phase-menstrual.webp'),
  'phase-ovulatory': require('@/assets/art/phase-ovulatory.webp'),
  spark: require('@/assets/art/spark.webp'),
} as const;
export type ArtName = keyof typeof ART;

/** An illustration (decorative: the text beside it carries the meaning). */
export function Art({ name, size = 48, ratio = 1 }: { name: ArtName; size?: number; ratio?: number }) {
  return <Image source={ART[name]} style={{ width: size, height: size / ratio }} contentFit="contain" alt="" />;
}

/** Dark paper hills filling their parent, for a title on Brand.ink. */
export function Hills() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={require('@/assets/art/hills.webp')} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="bottom" alt="" />
    </View>
  );
}
