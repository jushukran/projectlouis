import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import MovePlayer from '@/components/move-player';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Move, MoveLibrary } from '@/lib/moves';

const HEIGHT = 340;

type Props = {
  library: MoveLibrary;
  move: Move;
  form: string;
  focus: { id: string; region: string } | null;
  muscle?: number;
  onMuscle?: (muscle: number) => void;
  playing?: boolean;
  speed?: number;
  /** What a screen reader hears; the quiz must not give the answer away. */
  label: string;
};

/** The 3D figure on its card, with loading and "can't show" states. */
export function MoveStage({ library, move, form, focus, muscle = 0, onMuscle, playing = true, speed = 1, label }: Props) {
  const theme = useTheme();
  const [state, setState] = useState<{ id: string; is: 'ready' | 'failed' } | null>(null);
  const is = state?.id === move.id ? state.is : 'loading';
  return (
    <View style={[styles.stage, { backgroundColor: theme.glass, borderColor: theme.glassEdge }]}>
      <MovePlayer
        base={library.base}
        version={library.version}
        move={{ id: move.id, rig: move.rig, kit: move.kit }}
        label={label}
        shares={move.muscles.map((m) => m.share)}
        muscle={muscle}
        form={form}
        focus={focus}
        playing={playing}
        speed={speed}
        accent={theme.primary}
        height={HEIGHT}
        onMuscle={async (hit) => onMuscle?.(hit)}
        onState={async (next) => setState({ id: move.id, is: next })}
        dom={{ scrollEnabled: false, style: { height: HEIGHT, backgroundColor: 'transparent' } }}
      />
      {is === 'ready' ? null : (
        <View style={styles.over} pointerEvents="none">
          {is === 'loading' ? (
            <ActivityIndicator color={theme.tint} />
          ) : (
            <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
              The 3D move can’t be shown right now. Check your connection and open it again.
            </ThemedText>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { height: HEIGHT, borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  over: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  center: { textAlign: 'center' },
});
