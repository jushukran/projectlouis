import { router } from 'expo-router';
import { useState } from 'react';

import { InviteCards, useMyInvites } from '@/components/invites';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';

/**
 * Signed in without a role in the current business: no business yet, waiting for the owner (pending), or removed.
 * Offers open invites, starting a business, and "Check again".
 */
export default function Welcome() {
  const { session, profile, org, role, profileError, refreshProfile } = useAuth();
  const [checking, setChecking] = useState(false);
  const { invites, reload: reloadInvites } = useMyInvites();

  async function checkAgain() {
    setChecking(true);
    await Promise.all([refreshProfile(), reloadInvites()]);
    setChecking(false);
  }

  return (
    <Screen refreshing={checking} onRefresh={checkAgain}>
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
      <Card>
        <ThemedText type="smallBold">Run a business?</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Start your own. You become its owner and can invite your coaches and clients.
        </ThemedText>
        <Button title="Start a business" icon="sparkles" onPress={() => router.push('/new-business')} />
      </Card>
      <Button title="Check again" variant="secondary" busy={checking} onPress={checkAgain} />
    </Screen>
  );
}
