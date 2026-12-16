import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Card, Chips, Icon } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ACCESS_OPTIONS, FEATURES } from '@/lib/access';
import type { ContentAccess, LockedItem, PaidFeature } from '@/lib/types';

/** Shown to a client at the point of access when the paywall is on and they lack the feature. */
export function Paywall({ feature, items = [] }: { feature: PaidFeature; items?: readonly LockedItem[] }) {
  const theme = useTheme();
  const f = FEATURES.find((x) => x.value === feature)!;
  return (
    <Card>
      <View style={styles.row}>
        <Icon name="lock" size={18} color={theme.primary} />
        <ThemedText type="smallBold" style={styles.flex}>
          {f.label}
        </ThemedText>
        <Badge label="Premium" tone="warning" />
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {f.pitch}. It&apos;s part of Premium.
      </ThemedText>
      {items.map((i) => (
        <View key={i.id} style={styles.row}>
          <Icon name="lock" size={14} color={theme.textSecondary} />
          <ThemedText type="small" style={styles.flex} numberOfLines={1}>
            {i.title}
          </ThemedText>
        </View>
      ))}
      <ThemedText type="small" themeColor="textSecondary">
        Premium includes {FEATURES.map((x) => x.label.toLowerCase()).join(', ')}. Ask your coach to unlock it for you;
        in-app purchase is coming soon.
      </ThemedText>
    </Card>
  );
}

/** Free / Premium picker for a content editor (team). */
export function AccessChips({ value, onChange }: { value: ContentAccess; onChange: (v: ContentAccess) => void }) {
  return (
    <View style={styles.field}>
      <ThemedText type="smallBold">Access</ThemedText>
      <Chips options={ACCESS_OPTIONS} value={value} onChange={onChange} />
      <ThemedText type="small" themeColor="textSecondary">
        Premium is locked for clients without Premium once paid features are on (Settings).
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  field: { gap: Spacing.one },
});
