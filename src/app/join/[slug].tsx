import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Empty, ErrorText, Loading, Screen } from '@/components/ui';
import { Radius } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { logoUrl } from '@/lib/org';
import { supabase } from '@/lib/supabase';
import type { OrgPublic } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

/**
 * Public page of a business (/join/<slug>), readable signed out through org_public(). Joining gives the
 * `pending` role, or `customer` when the business has open sign-up. Roles are never self-selected.
 */
export default function Join() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { session, refreshProfile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: org, loading } = useLoad(async () => {
    const { data, error } = await supabase.rpc('org_public', { p_slug: slug });
    if (error) throw new Error(error.message);
    return ((data ?? []) as OrgPublic[])[0] ?? null;
  }, [slug]);

  async function join() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('join_org', { p_slug: slug });
    if (error) {
      console.error('[join] join_org failed', error);
      setError(error.message);
      setBusy(false);
      return;
    }
    await refreshProfile();
    setBusy(false);
    router.replace('/');
  }

  if (loading && !org) return <Loading />;
  if (!org) {
    return (
      <Screen>
        <Empty icon="search-x">No business has this link.</Empty>
      </Screen>
    );
  }

  const logo = logoUrl(org.logo_path);
  return (
    <Screen>
      <Card>
        {logo ? <Image source={logo} style={styles.logo} contentFit="contain" /> : null}
        <ThemedText type="subtitle">{org.name}</ThemedText>
      </Card>
      <ErrorText>{error}</ErrorText>
      {session ? (
        <Button title={`Join ${org.name}`} icon="log-in" busy={busy} onPress={join} />
      ) : (
        <>
          <Button
            title="Create an account"
            onPress={() => router.push({ pathname: '/sign-in', params: { org: org.slug, mode: 'sign-up' } })}
          />
          <Button
            title="I have an account"
            variant="secondary"
            onPress={() => router.push({ pathname: '/sign-in', params: { org: org.slug } })}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  logo: { width: 72, height: 72, borderRadius: Radius.md },
});
