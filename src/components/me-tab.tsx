import { useState } from 'react';

import { AvatarCard } from '@/components/avatar-builder';
import { IntakeForm } from '@/components/intake-form';
import { IntakeSummary } from '@/components/intake-summary';
import { MilestoneCard } from '@/components/milestones';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import type { AvatarState } from '@/lib/milestones';
import { supabase } from '@/lib/supabase';
import type { ClientProfile } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

/**
 * A client's own intake. Until it is submitted this IS the onboarding (the form opens by itself); afterwards
 * it shows their avatar, their milestones and the answers with an Edit button. RLS returns only the caller's own row.
 */
export function MeTab({ avatar }: { avatar: AvatarState }) {
  const { org, session } = useAuth();
  const [editing, setEditing] = useState(false);
  const { data, error, loading, reload } = useLoad(
    async () =>
      must(await supabase.from('client_profiles').select('*').eq('user_id', session?.user.id ?? '').maybeSingle()) as
        | ClientProfile
        | null,
    [session?.user.id],
  );

  if (loading && data === null && !error) return <Loading />;
  if (error) return <ErrorText>{error}</ErrorText>;

  if (!data?.submitted_at || editing) {
    return (
      <>
        {!data?.submitted_at ? (
          <Card>
            <ThemedText type="subtitle">Welcome{org ? ` to ${org.name}` : ''}!</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              A few quick questions so your coach can build the right plan for you. It takes about 3 minutes, and your
              answers save as you go.
            </ThemedText>
          </Card>
        ) : null}
        <IntakeForm
          profile={data}
          onDone={async () => {
            setEditing(false);
            await reload();
          }}
        />
        {editing ? <Button title="Cancel" variant="secondary" onPress={() => setEditing(false)} /> : null}
      </>
    );
  }

  return (
    <>
      <AvatarCard state={avatar} />
      <MilestoneCard state={avatar} />
      <IntakeSummary profile={data} />
      <Button title="Edit my answers" icon="pencil" variant="secondary" onPress={() => setEditing(true)} />
    </>
  );
}
