import { router } from 'expo-router';
import { useState } from 'react';

import { InviteCards, useMyInvites } from '@/components/invites';
import { ThemedText } from '@/components/themed-text';
import { Banner, Button, Card, ErrorText, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { Features } from '@/lib/features';
import { supabase } from '@/lib/supabase';

/**
 * Signed in without a role in the current business: no business yet, waiting for the owner (pending), or removed.
 * Offers open invites, starting a business, and "Check again".
 */
export default function Welcome() {
  const { session, profile, org, role, profileError, refreshProfile } = useAuth();
  const [checking, setChecking] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const { invites, reload: reloadInvites } = useMyInvites();

  async function checkAgain() {
    setChecking(true);
    await Promise.all([refreshProfile(), reloadInvites()]);
    setChecking(false);
  }

  return (
    <Screen refreshing={checking} onRefresh={checkAgain}>
      <Banner art="muse-hello" title="So glad you’re here" line="One more step and you’re in." />
      <ThemedText type="smallBold">Signed in as {profile?.email ?? session?.user.email}</ThemedText>
      <ErrorText>{profileError ? `Couldn't load your profile: ${profileError}` : null}</ErrorText>
      <InviteCards invites={invites} />
      {role === 'pending' && org ? (
        <Card>
          <ThemedText type="smallBold">Waiting for {org.name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            The owner will give you access. Once they do, tap “Check again”.
          </ThemedText>
        </Card>
      ) : null}
      {Features.homeOrg ? (
        role === 'pending' ? null : (
          <Card>
            <ThemedText type="smallBold">Join to get started</ThemedText>
            <ErrorText>{joinError}</ErrorText>
            <Button
              title="Join"
              icon="sparkles"
              busy={checking}
              onPress={async () => {
                setJoinError(null);
                const { error } = await supabase.rpc('join_org', { p_slug: Features.homeOrg });
                if (error) {
                  console.error('[welcome] join_org failed', error);
                  setJoinError(error.message);
                  return;
                }
                await checkAgain();
              }}
            />
          </Card>
        )
      ) : (
        <Card>
          <ThemedText type="smallBold">Run a business?</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Start your own. You become its owner and can invite your coaches and clients.
          </ThemedText>
          <Button title="Start a business" icon="sparkles" onPress={() => router.push('/new-business')} />
        </Card>
      )}
      <Button title="Check again" variant="secondary" busy={checking} onPress={checkAgain} />
    </Screen>
  );
}
