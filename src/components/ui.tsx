import { Lucide } from '@react-native-vector-icons/lucide';
import { useState, type ComponentProps, type PropsWithChildren, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Brand, Fonts, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type IconName = ComponentProps<typeof Lucide>['name'];

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  const theme = useTheme();
  return <Lucide name={name} size={size} color={color ?? theme.text} />;
}

export function Screen({
  children,
  refreshing,
  onRefresh,
}: PropsWithChildren<{ refreshing?: boolean; onRefresh?: () => void }>) {
  const theme = useTheme();
  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.screen}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={theme.tint} colors={[theme.primary]} />
        ) : undefined
      }>
      {children}
    </ScrollView>
  );
}

export function Heading({ children, right }: PropsWithChildren<{ right?: ReactNode }>) {
  return (
    <View style={styles.headingRow}>
      <ThemedText themeColor="textSecondary" style={styles.heading}>
        {children}
      </ThemedText>
      {right}
    </View>
  );
}

export function Card({ children, onPress, style }: PropsWithChildren<{ onPress?: () => void; style?: ViewStyle }>) {
  const theme = useTheme();
  const body = (pressed: boolean) => [
    styles.card,
    {
      backgroundColor: pressed ? theme.backgroundElement : theme.surface,
      borderColor: theme.border,
      boxShadow: `0 1px 2px ${theme.shadow}, 0 6px 16px ${theme.shadow}`,
    },
    style,
  ];
  if (!onPress) return <View style={body(false)}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => body(pressed)}>
      {children}
    </Pressable>
  );
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'accent' | 'secondary' | 'danger';
  icon?: IconName;
  disabled?: boolean;
  busy?: boolean;
};

export function Button({ title, onPress, variant = 'primary', icon, disabled, busy }: ButtonProps) {
  const theme = useTheme();
  // Candy buttons: a darker bottom edge that presses down.
  const { bg, fg, border, edge } = {
    primary: { bg: theme.primary, fg: theme.onPrimary, border: theme.primary, edge: theme.primaryDeep },
    accent: { bg: theme.accent, fg: theme.onAccent, border: theme.accent, edge: theme.accentDeep },
    secondary: { bg: theme.surface, fg: theme.text, border: theme.border, edge: theme.backgroundSelected },
    danger: { bg: theme.danger, fg: '#FFFFFF', border: theme.danger, edge: '#7E241B' },
  }[variant];
  const inactive = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, borderColor: border, borderBottomColor: edge, opacity: inactive ? 0.5 : 1 },
        pressed && !inactive && styles.pressed,
      ]}>
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={18} color={fg} /> : null}
          <ThemedText style={[styles.buttonText, { color: fg }]}>{title}</ThemedText>
        </>
      )}
    </Pressable>
  );
}

export function Field({ label, hint, ...input }: TextInputProps & { label: string; hint?: string }) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <ThemedText style={styles.label}>{label}</ThemedText>
      <TextInput
        placeholderTextColor={theme.textSecondary}
        {...input}
        onFocus={(e) => {
          setFocused(true);
          input.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          input.onBlur?.(e);
        }}
        style={[
          styles.input,
          {
            color: theme.text,
            backgroundColor: theme.surface,
            borderColor: focused ? theme.tint : theme.border,
          },
          input.multiline && styles.multiline,
          input.style,
        ]}
      />
      {hint ? (
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      ) : null}
    </View>
  );
}

export function Chips<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: selected ? theme.primary : theme.surface,
                borderColor: selected ? theme.primaryDeep : theme.border,
                borderBottomWidth: selected ? 3 : 1.5,
                opacity: pressed ? 0.8 : 1,
              },
            ]}>
            <ThemedText type={selected ? 'smallBold' : 'small'} style={{ color: selected ? theme.onPrimary : theme.text }}>
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Pick any number of options (toggle chips). */
export function MultiChips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: readonly T[];
  onChange: (v: T[]) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const selected = value.includes(o.value);
        return (
          <Pressable
            key={o.value}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(selected ? value.filter((v) => v !== o.value) : [...value, o.value])}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: selected ? theme.primary : theme.surface,
                borderColor: selected ? theme.primaryDeep : theme.border,
                borderBottomWidth: selected ? 3 : 1.5,
                opacity: pressed ? 0.8 : 1,
              },
            ]}>
            <ThemedText type={selected ? 'smallBold' : 'small'} style={{ color: selected ? theme.onPrimary : theme.text }}>
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Two to four mutually exclusive views of the same thing (a sliding-pill switch). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: theme.backgroundElement }]}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[
              styles.segment,
              selected && { backgroundColor: theme.raised, boxShadow: `0 1px 3px ${theme.shadow}` },
            ]}>
            <ThemedText type="smallBold" style={{ color: selected ? theme.text : theme.textSecondary }}>
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

function useTone(tone: Tone) {
  const theme = useTheme();
  return {
    neutral: { fg: theme.textSecondary, bg: theme.backgroundElement },
    info: { fg: theme.info, bg: theme.infoSoft },
    success: { fg: theme.success, bg: theme.successSoft },
    warning: { fg: theme.warning, bg: theme.warningSoft },
    danger: { fg: theme.danger, bg: theme.dangerSoft },
  }[tone];
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const { fg, bg } = useTone(tone);
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <View style={[styles.dot, { backgroundColor: fg }]} />
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

const NOTICE_ICON: Record<Tone, IconName> = {
  neutral: 'info',
  info: 'info',
  success: 'circle-check',
  warning: 'triangle-alert',
  danger: 'circle-alert',
};

/** A tinted message box: confirmations, warnings and errors next to the action they're about. */
export function Notice({ tone = 'info', children }: PropsWithChildren<{ tone?: Tone }>) {
  const { fg, bg } = useTone(tone);
  if (!children) return null;
  return (
    <View style={[styles.notice, { backgroundColor: bg }]} accessibilityRole={tone === 'danger' ? 'alert' : undefined}>
      <Icon name={NOTICE_ICON[tone]} size={18} color={fg} />
      <ThemedText type="small" style={[styles.flex, { color: fg }]}>
        {children}
      </ThemedText>
    </View>
  );
}

export function ErrorText({ children }: PropsWithChildren) {
  return <Notice tone="danger">{children}</Notice>;
}

export function Empty({ children, icon = 'inbox' }: PropsWithChildren<{ icon?: IconName }>) {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: theme.tintSoft }]}>
        <Icon name={icon} size={24} color={theme.tint} />
      </View>
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        {children}
      </ThemedText>
    </View>
  );
}

export function Loading() {
  const theme = useTheme();
  return <ActivityIndicator color={theme.tint} style={styles.loading} />;
}

export type TabItem<T extends string> = { value: T; label: string; icon: IconName; badge?: number };

/** Bottom tab bar for the role home screens; the screens switch content by state, not by route. */
export function TabBar<T extends string>({
  items,
  value,
  onChange,
}: {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.tabBar,
        { backgroundColor: theme.surface, borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom, Spacing.two) },
      ]}>
      <View style={styles.tabBarInner}>
        {items.map((item) => {
          const selected = item.value === value;
          const color = selected ? theme.tint : theme.textSecondary;
          return (
            <Pressable
              key={item.value}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={item.badge ? `${item.label}, ${item.badge} new` : item.label}
              onPress={() => onChange(item.value)}
              style={styles.tab}>
              <View style={[styles.tabIcon, selected && { backgroundColor: theme.tintSoft }]}>
                <Icon name={item.icon} size={22} color={color} />
                {item.badge ? (
                  <View style={[styles.tabBadge, { backgroundColor: theme.danger, borderColor: theme.surface }]}>
                    <Text style={styles.tabBadgeText}>{item.badge > 9 ? '9+' : item.badge}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.tabLabel, { color, fontWeight: selected ? 700 : 500 }]} numberOfLines={1}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// Rosette positions (% of the box) for the leopard-print decoration: [left, top, size, rotation].
const SPOTS = [
  [4, 6, 44, -20], [26, 2, 30, 30], [68, 4, 48, 15], [88, 20, 34, -35], [10, 30, 34, 40], [56, 24, 28, -10],
  [36, 16, 38, 25], [80, 44, 42, 5], [2, 52, 44, -15], [28, 46, 30, 35], [50, 58, 40, -30], [90, 66, 30, 20],
  [16, 74, 38, 10], [64, 80, 34, -25], [40, 88, 42, 15], [84, 90, 36, -5],
] as const;

/** Leopard-print rosettes over a hero background (decorative). */
export function LeopardSpots({ color = Brand.accent, opacity = 0.22 }: { color?: string; opacity?: number }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]}>
      {SPOTS.map(([left, top, size, rot], i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            left: `${left}%`,
            top: `${top}%`,
            width: size,
            height: size * 0.72,
            borderRadius: size,
            borderWidth: size * 0.16,
            borderColor: color,
            borderStyle: i % 3 === 0 ? 'dashed' : 'solid',
            transform: [{ rotate: `${rot}deg` }],
          }}
        />
      ))}
    </View>
  );
}

/** Placeholder app mark: the app's initial on a brand tile. Replace with the real logo (assets/images/icon.png). */
export function BrandMark({ size = 48 }: { size?: number }) {
  return (
    <View
      accessibilityLabel={Brand.name}
      style={[styles.mark, { width: size, height: size, borderRadius: size * 0.24, backgroundColor: Brand.primary }]}>
      <Text style={[styles.markText, { fontSize: size * 0.5, color: '#FFFFFF' }]}>{Brand.name.charAt(0)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  screen: {
    padding: Spacing.three,
    paddingBottom: Spacing.five,
    gap: 12,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.three },
  heading: { fontSize: 12, lineHeight: 16, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8 },
  card: { borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: 6 },
  button: {
    minHeight: 54,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    borderBottomWidth: 4.5,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  buttonText: { fontFamily: Fonts.rounded, fontSize: 17, fontWeight: 800, textAlign: 'center', flexShrink: 1 },
  pressed: { transform: [{ translateY: 3 }], borderBottomWidth: 1.5, marginBottom: 3 },
  field: { gap: 6 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: 600 },
  input: { minHeight: 50, borderRadius: Radius.md, borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { borderRadius: Radius.pill, borderWidth: 1.5, paddingHorizontal: 15, paddingVertical: 8 },
  segmented: { flexDirection: 'row', borderRadius: Radius.pill, padding: 4, gap: 4 },
  segment: { flex: 1, borderRadius: Radius.pill, paddingVertical: 9, alignItems: 'center' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  badgeText: { fontSize: 12, lineHeight: 16, fontWeight: 700 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: Radius.md, padding: 12 },
  empty: { alignItems: 'center', gap: 12, paddingVertical: Spacing.five, paddingHorizontal: Spacing.four },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  loading: { paddingVertical: Spacing.five },
  tabBar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  tabBarInner: { flexDirection: 'row', width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  tab: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 2 },
  tabIcon: { width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  tabBadge: {
    position: 'absolute',
    top: -2,
    right: 8,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: 800 },
  tabLabel: { fontSize: 11, lineHeight: 14 },
  mark: { alignItems: 'center', justifyContent: 'center' },
  markText: { fontFamily: Fonts.rounded, fontWeight: 800 },
});
