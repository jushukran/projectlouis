import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { BODY_BASE, BODY_MUSCLES } from '@/components/body-paths';
import { ThemedText } from '@/components/themed-text';
import { Segmented } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Muscle } from '@/lib/types';

type Region = 'upper' | 'lower';
const REGIONS: readonly { value: Region; label: string }[] = [
  { value: 'upper', label: 'Upper body' },
  { value: 'lower', label: 'Lower body' },
];
/** The part of the drawing each region shows: x, y, width, height. */
const FRAME: Record<Region, readonly [number, number, number, number]> = {
  upper: [-78, 34, 156, 178],
  lower: [-78, 178, 156, 200],
};
/** On the web react-native-svg turns onPress into responder props React DOM rejects; a null onPress lets onClick through. */
const tap = (fn: () => void): object => (Platform.OS === 'web' ? { onClick: fn, onPress: null } : { onPress: fn });

const LOWER: readonly Muscle[] = ['glutes', 'quads', 'hamstrings', 'calves'];

/**
 * Front and back torsos; tapping a muscle picks it. Screen readers skip it: put `Chips` of the same muscles below,
 * which also cover "full body" and "cardio".
 */
export function BodyMap<T extends Muscle | 'all'>({ value, onChange }: { value: T; onChange: (muscle: Muscle) => void }) {
  const theme = useTheme();
  const [shown, setShown] = useState<{ region: Region; picked: T }>({ region: LOWER.includes(value as Muscle) ? 'lower' : 'upper', picked: value });
  // A muscle picked elsewhere (the chips) turns the map to it; the switch still lets you look at the other half.
  const mapped = value in BODY_MUSCLES.front || value in BODY_MUSCLES.back;
  if (shown.picked !== value) {
    setShown({ region: mapped ? (LOWER.includes(value as Muscle) ? 'lower' : 'upper') : shown.region, picked: value });
  }
  const [x, y, w, h] = FRAME[shown.region];

  return (
    <View style={[styles.box, { backgroundColor: theme.glass, borderColor: theme.glassEdge }]}>
      <Segmented options={REGIONS} value={shown.region} onChange={(region) => setShown({ ...shown, region })} />
      <View style={styles.pair} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        {(['front', 'back'] as const).map((side) => (
          <View key={side} style={styles.side}>
            <Svg width="100%" style={{ aspectRatio: w / h }} viewBox={`${x} ${y} ${w} ${h}`}>
              <G transform="translate(1.5 3)" opacity={0.16}>
                {BODY_BASE.map((d, i) => (
                  <Path key={i} d={d} fill="#1C0808" />
                ))}
              </G>
              {BODY_BASE.map((d, i) => (
                <Path key={i} d={d} fill={theme.backgroundSelected} />
              ))}
              {(Object.entries(BODY_MUSCLES[side]) as [Muscle, readonly string[]][])
                .filter(([muscle]) => LOWER.includes(muscle) === (shown.region === 'lower'))
                .map(([muscle, paths]) => {
                const on = value === muscle || value === 'full_body';
                return (
                  <G key={muscle} {...tap(() => onChange(muscle))}>
                    {paths.map((d, i) => (
                      <Path key={i} d={d} fill={on ? theme.primary : theme.accent} fillOpacity={on ? 1 : 0.38} />
                    ))}
                  </G>
                );
              })}
            </Svg>
            <ThemedText type="small" themeColor="textSecondary">
              {side === 'front' ? 'Front' : 'Back'}
            </ThemedText>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.three },
  pair: { flexDirection: 'row', gap: Spacing.two, width: '100%', maxWidth: 460, alignSelf: 'center' },
  side: { flex: 1, alignItems: 'center', gap: Spacing.one },
});
