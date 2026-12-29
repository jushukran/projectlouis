import { useLocalSearchParams } from 'expo-router';

import { ActivityView } from '@/components/activity-view';
import { ClientCycle } from '@/components/client-cycle';
import { ClientPremium } from '@/components/client-premium';
import { ClientTraining } from '@/components/client-training';
import { STATUS_TONE } from '@/components/clients-tab';
import { IntakeSummary } from '@/components/intake-summary';
import { MilestoneCard } from '@/components/milestones';
import { Avatar } from '@/components/portrait';
import { ProgressView } from '@/components/progress-view';
import { Badge, Banner, Empty, ErrorText, Heading, Loading, Screen } from '@/components/ui';
import { onboardingStatus, STATUS_LABEL } from '@/lib/intake';
import { useAvatar } from '@/lib/milestones';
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

  const avatar = useAvatar(id);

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
      <Banner
        art="muse-hello"
        picture={avatar.look ? <Avatar look={avatar.look} size={112} /> : undefined}
        title={person.full_name || person.email}
        line={person.phone ? `${person.email} · ${person.phone}` : person.email}>
        <Badge label={STATUS_LABEL[status]} tone={STATUS_TONE[status]} />
      </Banner>
      <ProgressView clientId={person.id} asClient={false} clientName={person.full_name || person.email} />
      <MilestoneCard state={avatar} earnedOnly />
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
