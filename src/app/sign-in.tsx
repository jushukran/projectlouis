import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Art, Print } from '@/components/art';
import { PopUp, Scene } from '@/components/cub';
import { ThemedText } from '@/components/themed-text';
import { BrandMark, Button, ErrorText, Field, Segmented } from '@/components/ui';
import { Brand, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Features } from '@/lib/features';
import { endSentence } from '@/lib/format';
import { enter } from '@/lib/motion';
import { supabase } from '@/lib/supabase';
import type { OrgPublic } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

type Mode = 'sign-in' | 'sign-up';

const FEATURES = [
  { art: 'icon-cycle', title: 'Cycle synced', body: 'Know your phase, train with it' },
  { art: 'icon-dumbbell', title: 'Your program', body: 'Workouts built for you' },
  { art: 'icon-food', title: 'Phase foods', body: 'Eat for where you are' },
  { art: 'icon-calendar', title: 'Live classes', body: 'Book webinars and sessions' },
] as const;

export default function SignIn() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // Room for the scene beside the text, at full height; on narrower screens it sits on top.
  const wide = width >= 900 && width > height * 1.15;
  // Arriving from a business's public page (/join/<slug>): a new account joins that business (as pending).
  const params = useLocalSearchParams<{ org?: string; mode?: string; intent?: string }>();
  // ?intent=business: after sign-up the app goes straight to creating the business.
  const startingBusiness = params.intent === 'business' && !params.org;
  const bookingOrg = useLoad(async () => {
    if (!params.org) return null;
    const { data, error } = await supabase.rpc('org_public', { p_slug: params.org });
    if (error) console.error('[sign-in] org_public failed', error);
    return ((data ?? []) as OrgPublic[])[0] ?? null;
  }, [params.org]).data;
  const [mode, setMode] = useState<Mode>(params.mode === 'sign-up' ? 'sign-up' : 'sign-in');
  // First stop for someone who just opened the app; links that name a mode, business or intent skip it.
  const [intro, setIntro] = useState(!params.mode && !params.org && !params.intent);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === 'sign-in') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) setError(error.message);
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim() || null,
              ...(bookingOrg
                ? { org_slug: bookingOrg.slug }
                : Features.homeOrg && !startingBusiness
                  ? { org_slug: Features.homeOrg }
                  : {}),
              ...(startingBusiness ? { intent: 'business' } : {}),
            },
          },
        });
        if (error) setError(error.message);
        // With email confirmation on, Supabase returns a user but no session until the link is clicked.
        else if (!data.session) setNotice('Check your email to confirm your account, then sign in.');
      }
    } finally {
      setBusy(false);
    }
  }

  const canSubmit = email.includes('@') && password.length >= 6;

  if (intro) {
    return (
      <View style={[styles.flex, wide && styles.introWide, { backgroundColor: Brand.ink }]}>
      {wide ? (
        <View style={styles.sceneSide}>
          <Scene height={height + 1} />
        </View>
      ) : null}
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.intro, wide && styles.introCentre, { paddingBottom: insets.bottom + Spacing.four }]}>
        {wide ? null : (
          <View style={styles.scene}>
            <Scene height={Math.round(width * 0.54)} />
          </View>
        )}
        <View style={styles.introInner}>
          <View style={[styles.brandRow, styles.introBrand]}>
            <BrandMark size={56} />
            <View>
              <Text style={styles.brandName}>{Brand.name}</Text>
              <Text style={styles.brandTag}>{Brand.tagline.toUpperCase()}</Text>
            </View>
          </View>
          <Text style={styles.introTitle}>
            Strong in <Text style={{ color: Brand.light }}>every</Text> phase.
          </Text>
          <Text style={styles.heroBody}>
            Coaching, workouts and food that move with your cycle, not against it.
          </Text>
          <View style={styles.features}>
            {FEATURES.map((f, i) => (
              <Animated.View key={f.title} entering={enter(i)} style={styles.feature}>
                <View style={styles.featureHead}>
                  <Art name={f.art} size={36} />
                  <Text style={styles.featureTitle}>{f.title}</Text>
                </View>
                <Text style={styles.featureBody}>{f.body}</Text>
              </Animated.View>
            ))}
          </View>
          <Button
            title="Get started"
            icon="sparkles"
            onPress={() => {
              setMode('sign-up');
              setIntro(false);
            }}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setMode('sign-in');
              setIntro(false);
            }}
            style={styles.haveAccount}>
            <Text style={styles.haveAccountText}>I already have an account</Text>
          </Pressable>
        </View>
      </ScrollView>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.flex, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={[styles.hero, { backgroundColor: Brand.ink, paddingTop: insets.top + Spacing.five }]}>
          <Print name="night" />
          <View style={styles.brandRow}>
            <BrandMark size={56} />
            <View>
              <Text style={styles.brandName}>{Brand.name}</Text>
              <Text style={styles.brandTag}>{Brand.tagline.toUpperCase()}</Text>
            </View>
          </View>
          <Text style={styles.heroTitle}>
            {mode === 'sign-in' ? 'Welcome back' : startingBusiness ? 'Start your business' : 'Create your account'}
          </Text>
          <Text style={styles.heroBody}>
            {bookingOrg
              ? `Joining ${endSentence(bookingOrg.name)}`
              : startingBusiness
                ? 'Create your account, then set up your business in a minute.'
                : Brand.tagline}
          </Text>
        </View>

        <View style={styles.cardWrap}>
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border, boxShadow: `0 8px 24px ${theme.shadow}` },
            ]}>
            <Segmented
              options={[
                { value: 'sign-in', label: 'Sign in' },
                { value: 'sign-up', label: 'Create account' },
              ]}
              value={mode}
              onChange={(m) => {
                setMode(m);
                setError(null);
                setNotice(null);
              }}
            />

            {mode === 'sign-up' && (
              <Field label="Full name" value={fullName} onChangeText={setFullName} autoComplete="name" textContentType="name" />
            )}
            <Field
              label="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
            />
            <Field
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
              textContentType={mode === 'sign-in' ? 'password' : 'newPassword'}
              hint={mode === 'sign-up' ? 'At least 6 characters.' : undefined}
              onSubmitEditing={canSubmit ? submit : undefined}
            />

            <ErrorText>{error}</ErrorText>
            {notice ? <ThemedText type="small">{notice}</ThemedText> : null}

            <Button
              title={mode === 'sign-in' ? 'Sign in' : 'Create account'}
              icon={mode === 'sign-in' ? 'arrow-right' : undefined}
              onPress={submit}
              busy={busy}
              disabled={!canSubmit}
            />

            {mode === 'sign-up' && (
              <ThemedText type="small" themeColor="textSecondary">
                Invited by your coach? Use the email the invite went to and you&apos;re in right away.
              </ThemedText>
            )}
          </View>
          <View pointerEvents="none" style={styles.peek}>
            <PopUp height={78} delay={350}>
              <Art name="cub-peek" size={104} ratio={200 / 130} />
            </PopUp>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  intro: { flexGrow: 1, overflow: 'hidden', paddingHorizontal: Spacing.four },
  introInner: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: Spacing.three },
  introWide: { flexDirection: 'row' },
  introCentre: { justifyContent: 'center', paddingTop: Spacing.four },
  sceneSide: { flex: 1, overflow: 'hidden' },
  introBrand: { marginBottom: 0 },
  introTitle: { fontFamily: Fonts.rounded, color: '#FFFFFF', fontSize: 36, lineHeight: 40, fontWeight: 900, letterSpacing: -1 },
  // The foot is clipped by a pixel: scaled down, its last row blends with the sky behind it and shows as a line.
  scene: { marginHorizontal: -Spacing.four, marginBottom: Spacing.three, overflow: 'hidden' },
  features: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: Spacing.two },
  feature: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: Radius.lg,
    padding: 10,
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  featureHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  featureTitle: { flex: 1, fontFamily: Fonts.rounded, color: '#FFFFFF', fontSize: 14, lineHeight: 18, fontWeight: 800 },
  featureBody: { color: '#C7D3CC', fontSize: 13, lineHeight: 18 },
  haveAccount: { alignSelf: 'center', padding: Spacing.two },
  haveAccountText: { color: '#FFFFFF', fontSize: 15, fontWeight: 700, textDecorationLine: 'underline' },
  scroll: { flexGrow: 1, paddingBottom: Spacing.five },
  hero: {
    overflow: 'hidden',
    paddingHorizontal: Spacing.four,
    paddingBottom: 108,
    gap: Spacing.two,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  // Paws over the card's top edge; the box hides her until she pops up (10 of headroom for the overshoot).
  peek: { position: 'absolute', right: 20, top: -70, paddingTop: 10, overflow: 'hidden' },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: Spacing.four,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  brandName: { fontFamily: Fonts.rounded, color: '#FFFFFF', fontSize: 22, fontWeight: 800, letterSpacing: -0.3 },
  brandTag: { color: Brand.light, fontSize: 11, fontWeight: 800, letterSpacing: 1.2 },
  heroTitle: {
    fontFamily: Fonts.rounded,
    color: '#FFFFFF',
    fontSize: 30,
    lineHeight: 36,
    fontWeight: 800,
    letterSpacing: -0.5,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  heroBody: { color: '#D8E2DC', fontSize: 16, lineHeight: 24, width: '100%', maxWidth: 440, alignSelf: 'center' },
  cardWrap: { marginTop: -48, width: '92%', maxWidth: 440, alignSelf: 'center' },
  card: {
    padding: Spacing.four,
    gap: Spacing.three,
    borderRadius: Radius.lg + 6,
    borderWidth: StyleSheet.hairlineWidth,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
});
