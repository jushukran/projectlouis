import { useLocalSearchParams } from 'expo-router';

import { ActivityView } from '@/components/activity-view';
import { ClientCycle } from '@/components/client-cycle';
import { ClientPremium } from '@/components/client-premium';
import { ClientTraining } from '@/components/client-training';
import { STATUS_TONE } from '@/components/clients-tab';
import { IntakeSummary } from '@/components/intake-summary';
import { ProgressView } from '@/components/progress-view';
import { ThemedText } from '@/components/themed-text';
import { Badge, Card, Empty, ErrorText, Heading, Loading, Screen } from '@/components/ui';
import { onboardingStatus, STATUS_LABEL } from '@/lib/intake';
import { supabase } from '@/lib/supabase';
import type { ClientProfile, OrgPerson } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

/** One client's progress, intake, cycle and training for the team, opened from the Clients tab or by URL (RLS: team of the client's business). */
export default function ClientScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, reload } = useLoad(async () => {
    const [person, profile] = await Promise.all([
      supabase.from('org_people').select('*').eq('id', id).eq('role', 'customer').maybeSingle(),
      supabase.from('client_profiles').select('*').eq('user_id', id).maybeSingle(),
    ]);
    return { person: must(person) as OrgPerson | null, profile: must(profile) as ClientProfile | null };
  }, [id]);

  if (loading && !data) return <Loading />;
  if (!data?.person) {
    return (
      <Screen>
        <ErrorText>{error}</ErrorText>
        <Empty icon="search-x">Client not found, or you don&apos;t have access.</Empty>
      </Screen>
    );
  }

  const { person, profile } = data;
  const status = onboardingStatus(profile);
  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Card>
        <ThemedText type="subtitle">{person.full_name || person.email}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {person.email}
          {person.phone ? ` · ${person.phone}` : ''}
        </ThemedText>
        <Badge label={STATUS_LABEL[status]} tone={STATUS_TONE[status]} />
      </Card>
      <ProgressView clientId={person.id} asClient={false} clientName={person.full_name || person.email} />
      {profile ? (
        <IntakeSummary profile={profile} forCoach />
      ) : (
        <Empty icon="clipboard-list">They haven&apos;t started their intake yet.</Empty>
      )}
      <ClientCycle clientId={person.id} />
      <ClientTraining clientId={person.id} />
      <Heading>Activity</Heading>
      <ActivityView clientId={person.id} asClient={false} />
      <ClientPremium clientId={person.id} />
    </Screen>
  );
}
