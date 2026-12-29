import { Lucide } from '@react-native-vector-icons/lucide';
import { useEffect, useRef, useState, type ComponentProps, type PropsWithChildren, type ReactNode } from 'react';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import {
  AccessibilityInfo,
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  SlideInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Brand, Fonts, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

export type IconName = ComponentProps<typeof Lucide>['name'];

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  const theme = useTheme();
  return <Lucide name={name} size={size} color={color ?? theme.text} />;
}

// Motion: springs for touch, short fades for things that appear. Reanimated honours the system Reduce Motion setting
// for these (ReduceMotion.System); loops check useReducedMotion themselves.
const SPRING = { damping: 16, stiffness: 320, mass: 0.6 };
const APressable = Animated.createAnimatedComponent(Pressable);
const ENTER = FadeInDown.duration(260).easing(Easing.out(Easing.cubic));

/** A springy press (scale) plus the pressed flag for colour changes. */
function usePress(to = 0.97) {
  const [pressed, setPressed] = useState(false);
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return {
    pressed,
    style,
    handlers: {
      onPressIn: () => {
        setPressed(true);
        scale.set(withSpring(to, SPRING));
      },
      onPressOut: () => {
        setPressed(false);
        scale.set(withSpring(1, SPRING));
      },
    },
  };
}

/**
 * Behind every screen (decorative): soft brand blobs and a faint leopard print. Static on purpose: it sits outside
 * the ScrollView, so scrolling never repaints it, and the glass cards above show it through their translucent fill
 * (no live blur in lists).
 */
function Aura() {
  const theme = useTheme();
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundImage: [
              `radial-gradient(circle at 0% 0%, ${theme.primary}2E 0%, transparent 48%)`,
              `radial-gradient(circle at 100% 32%, ${theme.info}24 0%, transparent 42%)`,
              `radial-gradient(circle at 8% 78%, ${theme.accent}2E 0%, transparent 46%)`,
              `radial-gradient(circle at 92% 104%, ${theme.tint}29 0%, transparent 44%)`,
            ].join(', '),
          },
        ]}
      />
      <Print name="soft" opacity={0.06} />
    </View>
  );
}

export function Screen({
  children,
  refreshing,
  onRefresh,
  tabBar,
}: PropsWithChildren<{ refreshing?: boolean; onRefresh?: () => void; tabBar?: boolean }>) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      <Aura />
      <ScrollView
      style={styles.flex}
      contentContainerStyle={[styles.screen, tabBar && { paddingBottom: TAB_BAR_HEIGHT + Math.max(insets.bottom, Spacing.two) + Spacing.three }]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={theme.tint} colors={[theme.primary]} />
        ) : undefined
      }>
      {children}
      </ScrollView>
    </View>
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
  const press = usePress(0.985);
  const body = [
    styles.card,
    {
      backgroundColor: press.pressed ? theme.glassPressed : theme.glass,
      borderColor: theme.glassEdge,
      boxShadow: `inset 0 1px 0 ${theme.glassHighlight}, 0 1px 2px ${theme.shadow}, 0 8px 24px ${theme.shadow}`,
      // Frosted sheen: light from the top-left, fading out, so the card reads as glass over the blobs.
      backgroundImage: GLASS_SHEEN,
    },
    style,
  ];
  if (!onPress) {
    return (
      <Animated.View entering={ENTER} style={body}>
        {children}
      </Animated.View>
    );
  }
  return (
    <APressable accessibilityRole="button" onPress={onPress} {...press.handlers} entering={ENTER} style={[body, press.style]}>
      {children}
    </APressable>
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
  // Candy buttons: a darker edge under the pill that presses down. Drawn as a solid offset shadow, not a thicker
  // bottom border: iOS draws a seam where border colours meet on a rounded corner.
  const { bg, fg, border, edge } = {
    primary: { bg: theme.primary, fg: theme.onPrimary, border: theme.primary, edge: theme.primaryDeep },
    accent: { bg: theme.accent, fg: theme.onAccent, border: theme.accent, edge: theme.accentDeep },
    secondary: { bg: theme.glassStrong, fg: theme.text, border: theme.border, edge: theme.backgroundSelected },
    danger: { bg: theme.danger, fg: '#FFFFFF', border: theme.danger, edge: '#7E241B' },
  }[variant];
  const inactive = disabled || busy;
  const press = usePress(0.98);
  return (
    <APressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      {...press.handlers}
      style={[
        styles.button,
        {
          backgroundColor: bg,
          borderColor: border,
          opacity: inactive ? 0.5 : 1,
          boxShadow: press.pressed && !inactive ? `0 1px 0 ${edge}` : `0 4px 0 ${edge}, 0 8px 18px ${theme.shadow}`,
        },
        variant !== 'secondary' && styles.gloss,
        press.pressed && !inactive && styles.pressed,
        press.style,
      ]}>
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={18} color={fg} /> : null}
          <ThemedText style={[styles.buttonText, { color: fg }]}>{title}</ThemedText>
        </>
      )}
    </APressable>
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
            backgroundColor: theme.glassStrong,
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

function Chip({ label, selected, role, onPress }: { label: string; selected: boolean; role: 'button' | 'checkbox'; onPress: () => void }) {
  const theme = useTheme();
  const press = usePress(0.94);
  const pop = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else if (selected) pop.set(withSequence(withSpring(1.08, SPRING), withSpring(1, SPRING)));
  }, [selected, pop]);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  return (
    <Animated.View style={popStyle}>
      <APressable
        accessibilityRole={role}
        accessibilityState={role === 'checkbox' ? { checked: selected } : { selected }}
        onPress={onPress}
        {...press.handlers}
        style={[
          styles.chip,
          {
            backgroundColor: selected ? theme.primary : theme.glass,
            borderColor: selected ? theme.primary : theme.glassEdge,
            boxShadow: selected ? `0 3px 0 ${theme.primaryDeep}` : undefined,
          },
          selected && styles.gloss,
          press.style,
        ]}>
        <ThemedText type={selected ? 'smallBold' : 'small'} style={{ color: selected ? theme.onPrimary : theme.text }}>
          {label}
        </ThemedText>
      </APressable>
    </Animated.View>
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
  return (
    <View style={styles.chips}>
      {options.map((o) => (
        <Chip key={String(o.value)} label={o.label} selected={o.value === value} role="button" onPress={() => onChange(o.value)} />
      ))}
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
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const selected = value.includes(o.value);
        return (
          <Chip
            key={o.value}
            label={o.label}
            selected={selected}
            role="checkbox"
            onPress={() => onChange(selected ? value.filter((v) => v !== o.value) : [...value, o.value])}
          />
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
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const segW = width ? (width - SEG_PAD * 2 - SEG_GAP * (options.length - 1)) / options.length : 0;
  const x = useSharedValue(0);
  useEffect(() => {
    x.set(withSpring(index * (segW + SEG_GAP), SPRING));
  }, [index, segW, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return (
    <View
      style={[styles.segmented, { backgroundColor: theme.glassTrack, borderColor: theme.glassEdge }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {segW ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.segmentPill, { width: segW, backgroundColor: theme.raised, boxShadow: `0 1px 3px ${theme.shadow}` }, pill]}
        />
      ) : null}
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, selected && !segW && { backgroundColor: theme.raised }]}>
            <ThemedText
              type="smallBold"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              style={{ color: selected ? theme.text : theme.textSecondary }}>
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

// Tab bar content height above the safe-area padding (paddingTop 6 + icon 30 + gap 2 + label 14 + padding 4).
const TAB_BAR_HEIGHT = 56;

const SEG_PAD = 4;
const SEG_GAP = 4;

const SHEET_IN = SlideInDown.springify().damping(20).stiffness(180).mass(0.8);

/**
 * A slide-up sheet for forms over the current screen: a backdrop tap, the close button or Android back closes it.
 * One spring on enter (Reanimated, UI thread on native); the backdrop is the Modal's own fade.
 */
export function Sheet({
  visible,
  onClose,
  title,
  children,
}: PropsWithChildren<{ visible: boolean; onClose: () => void; title: string }>) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.sheetRoot}>
        <Pressable accessibilityLabel="Close" style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={onClose} />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.sheetWrap}
          pointerEvents="box-none">
          <Animated.View
            entering={SHEET_IN}
            accessibilityViewIsModal
            style={[
              styles.sheet,
              {
                marginTop: insets.top + Spacing.five,
                backgroundColor: theme.background,
                borderColor: theme.glassEdge,
                boxShadow: `inset 0 1px 0 ${theme.glassHighlight}, 0 -8px 32px rgba(10, 25, 21, 0.25)`,
                backgroundImage: GLASS_SHEEN,
              },
            ]}>
            <View style={[styles.sheetHandle, { backgroundColor: theme.backgroundSelected }]} />
            <View style={styles.sheetHead}>
              <ThemedText type="subtitle" style={styles.flex} numberOfLines={1}>
                {title}
              </ThemedText>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12}>
                <Icon name="x" />
              </Pressable>
            </View>
            <ScrollView
              contentContainerStyle={[styles.sheetBody, { paddingBottom: Math.max(insets.bottom, Spacing.three) + Spacing.three }]}
              keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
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
    <Animated.View
      entering={FadeIn.duration(220)}
      style={[styles.notice, { backgroundColor: bg }]}
      accessibilityRole={tone === 'danger' ? 'alert' : undefined}>
      <Icon name={NOTICE_ICON[tone]} size={18} color={fg} />
      <ThemedText type="small" style={[styles.flex, { color: fg }]}>
        {children}
      </ThemedText>
    </Animated.View>
  );
}

export function ErrorText({ children }: PropsWithChildren) {
  return <Notice tone="danger">{children}</Notice>;
}

export function Empty({ children, icon = 'inbox' }: PropsWithChildren<{ icon?: IconName }>) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (!reduce) y.set(withRepeat(withTiming(-5, { duration: 1600, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [reduce, y]);
  const float = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  const art = EMPTY_ART[icon];
  return (
    <Animated.View entering={ENTER} style={styles.empty}>
      {art ? (
        <Animated.View style={float}>
          <Art name={art} size={124} />
        </Animated.View>
      ) : (
        <Animated.View style={[styles.emptyIcon, { backgroundColor: theme.tintSoft }, float]}>
          <Icon name={icon} size={24} color={theme.tint} />
        </Animated.View>
      )}
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        {children}
      </ThemedText>
    </Animated.View>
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
    <Glass style={[styles.tabBar, { borderTopColor: theme.glassEdge, paddingBottom: Math.max(insets.bottom, Spacing.two) }]}>
      <View style={styles.tabBarInner}>
        {items.map((item) => (
          <TabButton key={item.value} item={item} selected={item.value === value} onPress={() => onChange(item.value)} />
        ))}
      </View>
    </Glass>
  );
}

const GLASS_SHEEN = 'linear-gradient(160deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 42%)';

/** iOS "Reduce Transparency": glass falls back to the opaque surface colour. */
function useReduceTransparency() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then(setReduce)
      .catch((e) => console.warn('isReduceTransparencyEnabled', e));
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

/**
 * A frosted panel for SMALL, FIXED surfaces (tab bar, a floating header): never for list items or anything that
 * scrolls, where a live blur costs frames. iOS: native blur under the translucent fill; web: backdrop-filter;
 * Android (blur off by default in expo-blur) and Reduce Transparency: the fill alone, opaque enough to read.
 */
export function Glass({ style, children }: PropsWithChildren<{ style?: ComponentProps<typeof View>['style'] }>) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const reduce = useReduceTransparency();
  const fill = { backgroundColor: reduce ? theme.surface : theme.glassStrong };
  if (Platform.OS === 'web') {
    return <View style={[fill, { backdropFilter: 'blur(18px) saturate(160%)' }, style]}>{children}</View>;
  }
  if (Platform.OS !== 'ios' || reduce) return <View style={[fill, style]}>{children}</View>;
  return (
    <View style={[{ overflow: 'hidden' }, style]}>
      <BlurView intensity={40} tint={dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: dark ? 'rgba(14,33,27,0.55)' : 'rgba(255,251,246,0.5)' }]} />
      {children}
    </View>
  );
}

function TabButton<T extends string>({ item, selected, onPress }: { item: TabItem<T>; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  const color = selected ? theme.tint : theme.textSecondary;
  const bounce = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else if (selected) bounce.set(withSequence(withSpring(1.15, SPRING), withSpring(1, SPRING)));
  }, [selected, bounce]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: bounce.get() }] }));
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={item.badge ? `${item.label}, ${item.badge} new` : item.label}
      onPress={onPress}
      style={styles.tab}>
      <Animated.View style={[styles.tabIcon, selected && { backgroundColor: theme.tintSoft }, style]}>
        <Icon name={item.icon} size={22} color={color} />
        {item.badge ? (
          <Animated.View
            entering={FadeIn.duration(200)}
            style={[styles.tabBadge, { backgroundColor: theme.danger, borderColor: theme.surface }]}>
            <Text style={styles.tabBadgeText}>{item.badge > 9 ? '9+' : item.badge}</Text>
          </Animated.View>
        ) : null}
      </Animated.View>
      <Text style={[styles.tabLabel, { color, fontWeight: selected ? 700 : 500 }]} numberOfLines={1}>
        {item.label}
      </Text>
    </Pressable>
  );
}

// Illustrations, drawn by scripts/draw-art.py: edit the script and run it again, not the files.
const ART = {
  'cub-camera': require('@/assets/art/cub-camera.svg'),
  'cub-chart': require('@/assets/art/cub-chart.svg'),
  'cub-chat': require('@/assets/art/cub-chat.svg'),
  'cub-crew': require('@/assets/art/cub-crew.svg'),
  'cub-date': require('@/assets/art/cub-date.svg'),
  'cub-hello': require('@/assets/art/cub-hello.svg'),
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
      <Image source={PRINT[name]} style={styles.flex} contentFit="cover" alt="" />
    </View>
  );
}

/** The welcome scene, full width; its foot is Brand.ink. */
export function Scene({ height }: { height: number }) {
  return (
    <Image
      source={require('@/assets/art/scene.svg')}
      style={{ width: '100%', height, marginBottom: -1 }}
      contentFit="cover"
      contentPosition="bottom"
      alt=""
    />
  );
}

/** Top of a page: its name, a line about it, and the cub on a leopard spot. */
export function Banner({ art, title, line, children }: PropsWithChildren<{ art: ArtName; title: string; line?: string | null }>) {
  const theme = useTheme();
  return (
    <Animated.View entering={ENTER} style={[styles.banner, { backgroundColor: theme.tintSoft, borderColor: theme.glassEdge }]}>
      <View style={styles.bannerText}>
        <ThemedText type="subtitle" numberOfLines={3}>
          {title}
        </ThemedText>
        {line ? <ThemedText type="small">{line}</ThemedText> : null}
        {children}
      </View>
      <View style={styles.bannerArt}>
        <View style={styles.bannerSpot}>
          <Print name="rose" />
        </View>
        <Art name={art} size={116} />
      </View>
    </Animated.View>
  );
}

// Empty states: the cub for each icon.
const EMPTY_ART: Partial<Record<IconName, ArtName>> = {
  'chart-column': 'cub-chart',
  'clipboard-check': 'cub-plan',
  'clipboard-list': 'cub-plan',
  'flower-2': 'cub-yoga',
  'message-circle': 'cub-chat',
  'party-popper': 'cub-party',
  'search-x': 'cub-search',
  calendar: 'cub-date',
  dumbbell: 'cub-lift',
  footprints: 'cub-shoe',
  image: 'cub-camera',
  library: 'cub-read',
  ruler: 'cub-tape',
  target: 'cub-target',
  trophy: 'cub-trophy',
  users: 'cub-crew',
};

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
    marginBottom: 4,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  buttonText: { fontFamily: Fonts.rounded, fontSize: 17, fontWeight: 800, textAlign: 'center', flexShrink: 1 },
  pressed: { top: 3 },
  gloss: { backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 55%)' },
  field: { gap: 6 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: 600 },
  input: { minHeight: 50, borderRadius: Radius.md, borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { borderRadius: Radius.pill, borderWidth: 1.5, paddingHorizontal: 15, paddingVertical: 8 },
  segmented: { flexDirection: 'row', borderRadius: Radius.pill, borderWidth: StyleSheet.hairlineWidth, padding: SEG_PAD, gap: SEG_GAP },
  segmentPill: { position: 'absolute', top: SEG_PAD, bottom: SEG_PAD, left: SEG_PAD, borderRadius: Radius.pill },
  segment: { flex: 1, borderRadius: Radius.pill, paddingVertical: 9, paddingHorizontal: 4, alignItems: 'center' },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(10, 25, 21, 0.45)' },
  sheetWrap: { maxHeight: '100%', width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  sheet: {
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    overflow: 'hidden',
    flexShrink: 1,
  },
  sheetHandle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginTop: 8 },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.one,
  },
  sheetBody: { padding: Spacing.three, gap: 12 },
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
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 124,
    borderRadius: Radius.lg + 6,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    paddingLeft: Spacing.three,
  },
  bannerText: { flex: 1, gap: 4, paddingVertical: Spacing.three },
  bannerArt: { width: 136, alignSelf: 'stretch', minHeight: 124, alignItems: 'center', justifyContent: 'flex-end' },
  bannerSpot: { position: 'absolute', width: 150, height: 150, borderRadius: 75, right: -22, bottom: -34, overflow: 'hidden' },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  loading: { paddingVertical: Spacing.five },
  tabBar: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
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
