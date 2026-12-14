import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Card, Notice, type Tone } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { Features } from '@/lib/features';
import { formatDay } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { OrgSubscription, SubscriptionStatus } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const DAY_MS = 24 * 60 * 60 * 1000;
const WARN_DAYS = 5;

const STATUS: Record<SubscriptionStatus, { label: string; tone: Tone }> = {
  comped: { label: 'Free (comped)', tone: 'success' },
  trialing: { label: 'Free trial', tone: 'info' },
  active: { label: 'Active', tone: 'success' },
  past_due: { label: 'Payment due', tone: 'warning' },
  canceled: { label: 'Cancelled', tone: 'danger' },
  incomplete: { label: 'Incomplete', tone: 'warning' },
  incomplete_expired: { label: 'Expired', tone: 'danger' },
  unpaid: { label: 'Unpaid', tone: 'danger' },
  paused: { label: 'Paused', tone: 'warning' },
};

/** The current business's subscription row (RLS: its members) and whether it may write (org_active). */
export function useSubscription() {
  const { org } = useAuth();
  const orgId = org?.id;
  const { data, error, reload } = useLoad(async () => {
    if (!orgId || !Features.subscriptions) return null;
    const [row, active] = await Promise.all([
      supabase.from('org_subscriptions').select('*').maybeSingle(),
      supabase.rpc('org_active'),
    ]);
    const sub = must(row) as OrgSubscription | null;
    // Read the clock here, not during render (render must stay pure).
    const daysLeft =
      sub?.status === 'trialing' && sub.trial_ends_at
        ? Math.max(0, Math.ceil((new Date(sub.trial_ends_at).getTime() - Date.now()) / DAY_MS))
        : null;
    return { sub, daysLeft, active: must(active) === true };
  }, [orgId]);
  return {
    sub: data?.sub ?? null,
    daysLeft: data?.daysLeft ?? null,
    active: data?.active ?? true,
    loaded: !!data,
    error,
    reload,
  };
}

/**
 * Strip at the top of each home: read-only notice when the business's subscription has lapsed, and for the owner
 * a reminder near the end of the trial. Nothing when the feature flag is off.
 */
export function SubscriptionBanner() {
  const { role } = useAuth();
  const { daysLeft, active, loaded } = useSubscription();
  if (!Features.subscriptions || !loaded) return null;
  const trialEnding = role === 'owner' && active && daysLeft !== null && daysLeft <= WARN_DAYS;
  if (active && !trialEnding) return null;
  return (
    <Notice tone={active ? 'warning' : 'danger'}>
      {!active
        ? role === 'owner'
          ? 'Your subscription has lapsed. The app is read-only until you subscribe; nothing has been deleted.'
          : 'This business is read-only for now. Your data is safe; the owner needs to renew.'
        : `Your free trial ends in ${daysLeft} day${daysLeft === 1 ? '' : 's'}.`}
    </Notice>
  );
}

/** Settings card for the owner: plan status and dates. Billing actions belong to your billing Edge Function. */
export function SubscriptionCard() {
  const { sub, active, error } = useSubscription();
  if (!Features.subscriptions) return null;
  const status = sub ? STATUS[sub.status] : null;
  return (
    <Card>
      <View style={styles.row}>
        <ThemedText type="smallBold">Subscription</ThemedText>
        {status ? <Badge label={status.label} tone={active ? status.tone : 'danger'} /> : null}
      </View>
      {sub?.status === 'trialing' && sub.trial_ends_at ? (
        <ThemedText type="small" themeColor="textSecondary">
          Trial ends {formatDay(sub.trial_ends_at)}.
        </ThemedText>
      ) : null}
      {sub?.current_period_end ? (
        <ThemedText type="small" themeColor="textSecondary">
          Paid until {formatDay(sub.current_period_end)}.
        </ThemedText>
      ) : null}
      {!active ? <Notice tone="danger">Read-only until the subscription is renewed.</Notice> : null}
      <Notice tone="danger">{error}</Notice>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
});
