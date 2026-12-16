import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { BrandMark, Button, ErrorText, Field, LeopardSpots, Segmented } from '@/components/ui';
import { Brand, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Features } from '@/lib/features';
import { endSentence } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { OrgPublic } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

type Mode = 'sign-in' | 'sign-up';

const FEATURES = [
  { emoji: '🌸', title: 'Cycle synced', body: 'Know your phase, train with it' },
  { emoji: '💪', title: 'Your program', body: 'Workouts built for you' },
  { emoji: '🥗', title: 'Phase foods', body: 'Eat for where you are' },
  { emoji: '📅', title: 'Live classes', body: 'Book webinars and sessions' },
] as const;

export default function SignIn() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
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
      <ScrollView
        style={{ backgroundColor: Brand.ink }}
        contentContainerStyle={[styles.intro, { paddingTop: insets.top + Spacing.five, paddingBottom: insets.bottom + Spacing.four }]}>
        <LeopardSpots />
        <View style={[styles.blob, styles.blobPink]} />
        <View style={[styles.blob, styles.blobOcean]} />
        <View style={styles.introInner}>
          <View style={styles.brandRow}>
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
            {FEATURES.map((f) => (
              <View key={f.title} style={styles.feature}>
                <Text style={styles.featureEmoji}>{f.emoji}</Text>
                <Text style={styles.featureTitle}>{f.title}</Text>
                <Text style={styles.featureBody}>{f.body}</Text>
              </View>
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
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.flex, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={[styles.hero, { backgroundColor: Brand.ink, paddingTop: insets.top + Spacing.five }]}>
          <LeopardSpots opacity={0.26} />
          <View style={[styles.bubble, styles.bubbleA]} />
          <View style={[styles.bubble, styles.bubbleB]} />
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
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  intro: { flexGrow: 1, overflow: 'hidden', paddingHorizontal: Spacing.four, justifyContent: 'center' },
  introInner: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: Spacing.three },
  introTitle: { fontFamily: Fonts.rounded, color: '#FFFFFF', fontSize: 40, lineHeight: 44, fontWeight: 900, letterSpacing: -1 },
  blob: { position: 'absolute', borderRadius: 999 },
  blobPink: { width: 260, height: 260, right: -90, top: -60, backgroundColor: 'rgba(166, 30, 94, 0.55)' },
  blobOcean: { width: 200, height: 200, left: -80, bottom: -40, backgroundColor: 'rgba(28, 92, 128, 0.5)' },
  features: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: Spacing.two },
  feature: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: Radius.lg,
    padding: 14,
    gap: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  featureEmoji: { fontSize: 26, marginBottom: 4 },
  featureTitle: { fontFamily: Fonts.rounded, color: '#FFFFFF', fontSize: 16, fontWeight: 800 },
  featureBody: { color: '#C7D3CC', fontSize: 13, lineHeight: 18 },
  haveAccount: { alignSelf: 'center', padding: Spacing.two },
  haveAccountText: { color: '#FFFFFF', fontSize: 15, fontWeight: 700, textDecorationLine: 'underline' },
  scroll: { flexGrow: 1, paddingBottom: Spacing.five },
  hero: {
    overflow: 'hidden',
    paddingHorizontal: Spacing.four,
    paddingBottom: 72,
    gap: Spacing.two,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  bubble: { position: 'absolute', borderRadius: 999, backgroundColor: 'rgba(240, 141, 187, 0.22)' },
  bubbleA: { width: 220, height: 220, right: -60, top: -40 },
  bubbleB: { width: 120, height: 120, right: 90, bottom: -50, backgroundColor: 'rgba(28, 92, 128, 0.35)' },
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
  brandTag: { color: Brand.light, fontSize: 12, fontWeight: 800, letterSpacing: 3 },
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
  cardWrap: { marginTop: -48, paddingHorizontal: Spacing.three },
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
