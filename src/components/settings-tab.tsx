import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { SubscriptionCard } from '@/components/subscription';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Heading, Notice, Segmented } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { isHexColor } from '@/lib/brand';
import { SLUG } from '@/lib/format';
import { joinLink, logoUrl, uploadLogo } from '@/lib/org';
import { supabase } from '@/lib/supabase';
import type { RpcResult } from '@/lib/types';

/** Owner settings: business name, public link, time zone, brand colours and logo (update_organization). */
export function SettingsTab() {
  const { org, role, refreshProfile } = useAuth();
  const theme = useTheme();
  const [name, setName] = useState(org?.name ?? '');
  const [slug, setSlug] = useState(org?.slug ?? '');
  const [timezone, setTimezone] = useState(org?.timezone ?? 'UTC');
  const [primary, setPrimary] = useState(org?.brand_primary ?? '');
  const [accent, setAccent] = useState(org?.brand_accent ?? '');
  const [header, setHeader] = useState(org?.brand_header ?? '');
  const [logo, setLogo] = useState(org?.logo_path ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (!org) return null;
  if (role !== 'owner') {
    return (
      <>
        <Card>
          <ThemedText type="smallBold">{org.name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Only the owner can change the business&apos;s settings.
          </ThemedText>
        </Card>
        <LeaveBusiness />
      </>
    );
  }

  const colourOk = [primary, accent, header].every((c) => c === '' || isHexColor(c));
  const valid = name.trim().length >= 2 && SLUG.test(slug) && !!timezone.trim() && colourOk;

  async function save(nextLogo = logo) {
    if (!org) return;
    setBusy('save');
    setError(null);
    setSaved(false);
    const { error } = await supabase.rpc('update_organization', {
      p_name: name.trim(),
      p_slug: slug,
      p_timezone: timezone.trim(),
      p_brand_primary: primary,
      p_brand_accent: accent,
      p_brand_header: header,
      p_logo_path: nextLogo ?? '',
    });
    setBusy(null);
    if (error) {
      console.error('[settings] update_organization failed', error);
      setError(error.message);
      return;
    }
    setSaved(true);
    await refreshProfile();
  }

  async function pickLogo() {
    if (!org) return;
    setBusy('logo');
    setError(null);
    try {
      const path = await uploadLogo(org.id);
      if (path) {
        setLogo(path);
        await save(path);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const logoSrc = logoUrl(logo);

  async function setOpenSignup(open: boolean) {
    setBusy('signup');
    setError(null);
    const { data, error } = await supabase.rpc('set_open_signup', { p_open: open });
    setBusy(null);
    const r = data as RpcResult | null;
    if (error || !r?.ok) {
      console.error('[settings] set_open_signup failed', error ?? r);
      setError(error?.message ?? 'Only the owner can change this.');
      return;
    }
    await refreshProfile();
  }

  async function setPaywall(on: boolean) {
    setBusy('paywall');
    setError(null);
    const { data, error } = await supabase.rpc('set_paywall', { p_on: on });
    setBusy(null);
    const r = data as RpcResult | null;
    if (error || !r?.ok) {
      console.error('[settings] set_paywall failed', error ?? r);
      setError(error?.message ?? 'Only the owner can change this.');
      return;
    }
    await refreshProfile();
  }

  return (
    <>
      <Heading>Paid features</Heading>
      <Card>
        <ThemedText type="small" themeColor="textSecondary">
          When on, clients keep the free basics (intake, cycle log and today&apos;s phase, class schedule, goals, body
          and challenges), and need Premium for programs, phase guidance, premium library items, class booking and
          coaching. Mark content Free or Premium where you edit it. Give a client free access from their page.
        </ThemedText>
        <Segmented
          options={[
            { value: 'off', label: 'Everything free' },
            { value: 'on', label: 'Paid features on' },
          ]}
          value={org.paywall ? 'on' : 'off'}
          onChange={(v) => {
            if (busy !== 'paywall') void setPaywall(v === 'on');
          }}
        />
      </Card>
      <Heading>New sign-ups</Heading>
      <Card>
        <ThemedText type="small" themeColor="textSecondary">
          People who sign up through your link (or the app) either become clients straight away, or wait for you to
          give them access in the Team tab.
        </ThemedText>
        <Segmented
          options={[
            { value: 'open', label: 'Join instantly' },
            { value: 'approve', label: 'I approve each' },
          ]}
          value={org.open_signup ? 'open' : 'approve'}
          onChange={(v) => {
            if (busy !== 'signup') void setOpenSignup(v === 'open');
          }}
        />
      </Card>
      <Heading>Business</Heading>
      <Card>
        <Field label="Name" value={name} onChangeText={setName} />
        <Field
          label="Public link"
          value={slug}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={(v) => setSlug(v.toLowerCase())}
          hint={SLUG.test(slug) ? `People join at ${joinLink(slug)}` : 'Lowercase letters, digits and dashes.'}
        />
        <Field
          label="Time zone"
          value={timezone}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={setTimezone}
          hint="e.g. America/Toronto"
        />
      </Card>

      <Heading>Branding</Heading>
      <Card>
        <View style={styles.logoRow}>
          {logoSrc ? (
            <Image source={logoSrc} style={[styles.logo, { borderColor: theme.border }]} contentFit="contain" />
          ) : (
            <View style={[styles.logo, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]} />
          )}
          <View style={styles.flex}>
            <Button title={logo ? 'Change logo' : 'Add logo'} icon="image" variant="secondary" busy={busy === 'logo'} onPress={pickLogo} />
          </View>
        </View>
        <Field label="Main colour" value={primary} onChangeText={setPrimary} autoCapitalize="none" placeholder="#A61E5E" />
        <Field label="Accent colour" value={accent} onChangeText={setAccent} autoCapitalize="none" placeholder="#F2A541" />
        <Field
          label="Header colour"
          value={header}
          onChangeText={setHeader}
          autoCapitalize="none"
          placeholder="#0E2A22"
          hint="#RRGGBB, or leave empty for the app's defaults. Text colours are picked for contrast."
        />
        {!colourOk ? <Notice tone="warning">Colours must look like #1A2B3C.</Notice> : null}
      </Card>

      <ErrorText>{error}</ErrorText>
      {saved ? <Notice tone="success">Saved.</Notice> : null}
      <Button title="Save" icon="check" disabled={!valid} busy={busy === 'save'} onPress={() => save()} />

      <SubscriptionCard />
      <Button title="Start another business" icon="plus" variant="secondary" onPress={() => router.push('/new-business')} />
    </>
  );
}

function LeaveBusiness() {
  const { refreshProfile } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function leave() {
    setBusy(true);
    const { error } = await supabase.rpc('leave_org');
    setBusy(false);
    if (error) {
      console.error('[settings] leave_org failed', error);
      setError(error.message);
      return;
    }
    await refreshProfile();
    router.replace('/');
  }

  return (
    <>
      <ErrorText>{error}</ErrorText>
      {confirming ? (
        <Card>
          <ThemedText type="smallBold">Leave this business?</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            You lose access until the owner invites you again.
          </ThemedText>
          <Button title="Leave" variant="danger" busy={busy} onPress={leave} />
          <Button title="Stay" variant="secondary" onPress={() => setConfirming(false)} />
        </Card>
      ) : (
        <Button title="Leave business" icon="log-out" variant="secondary" onPress={() => setConfirming(true)} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  logo: { width: 64, height: 64, borderRadius: Radius.md, borderWidth: StyleSheet.hairlineWidth },
});
