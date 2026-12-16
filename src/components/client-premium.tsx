import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Chips, ErrorText, Heading } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { COMP_LENGTHS, FEATURE_LABEL, FEATURES } from '@/lib/access';
import { useAuth } from '@/lib/auth';
import { formatDay } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { ClientEntitlement, EntitlementFeature, RpcResult } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const FEATURE_PICK: readonly { value: EntitlementFeature; label: string }[] = [
  { value: 'premium', label: 'Premium (everything)' },
  ...FEATURES.map((f) => ({ value: f.value, label: f.label })),
];

const REFUSAL: Record<string, string> = {
  owner_only: 'Only the owner can give or end free access.',
  not_found: 'That person is not a client of this business.',
  invalid: 'Pick a feature and a length.',
};

/** A client's paid access on /client/[id]: the team reads it; the owner comps or ends comps (comp_client, end_comp). */
export function ClientPremium({ clientId }: { clientId: string }) {
  const { org, role } = useAuth();
  const owner = role === 'owner';
  const [feature, setFeature] = useState<EntitlementFeature>('premium');
  const [days, setDays] = useState(30);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { data, error, reload } = useLoad(async () => {
    const rows = must(
      await supabase.from('client_entitlements').select('*').eq('user_id', clientId).order('created_at'),
    ) as ClientEntitlement[];
    return { rows, now: Date.now() };
  }, [clientId]);

  async function call(key: string, fn: 'comp_client' | 'end_comp', args: Record<string, unknown>) {
    setBusy(key);
    setErr(null);
    const { data: res, error: e } = await supabase.rpc(fn, args);
    setBusy(null);
    const r = res as RpcResult | null;
    if (e || !r?.ok) {
      const reason = r && !r.ok ? r.reason : '';
      console.error(`[premium] ${fn} failed`, clientId, e ?? r);
      setErr(e?.message ?? REFUSAL[reason] ?? `Couldn't do that (${reason}).`);
      return;
    }
    await reload();
  }

  const rows = data?.rows ?? [];
  const live = (e: ClientEntitlement) => !e.expires_at || Date.parse(e.expires_at) > (data?.now ?? 0);
  return (
    <>
      <Heading>Premium</Heading>
      <Card>
        <ThemedText type="small" themeColor="textSecondary">
          {org?.paywall
            ? 'Paid features are on: this client needs Premium (or the feature) to use them.'
            : 'Paid features are off (Settings), so this client has everything for now.'}
        </ThemedText>
        <ErrorText>{error ?? err}</ErrorText>
        {rows.length ? (
          rows.map((e) => (
            <View key={e.id} style={styles.row}>
              <View style={styles.flex}>
                <ThemedText type="smallBold">{FEATURE_LABEL[e.feature]}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {e.source === 'comp' ? 'Free from you' : `Paid (${e.source})`} ·{' '}
                  {e.expires_at ? `${live(e) ? 'until' : 'ended'} ${formatDay(e.expires_at)}` : 'no end'}
                </ThemedText>
              </View>
              {live(e) ? <Badge label="Active" tone="success" /> : <Badge label="Ended" />}
              {owner && e.source === 'comp' && live(e) ? (
                <Button
                  title="End"
                  variant="secondary"
                  busy={busy === e.id}
                  onPress={() => call(e.id, 'end_comp', { p_client: clientId, p_feature: e.feature })}
                />
              ) : null}
            </View>
          ))
        ) : (
          <ThemedText type="small">No paid access yet.</ThemedText>
        )}
        {owner ? (
          <>
            <ThemedText type="smallBold">Give free access</ThemedText>
            <Chips options={FEATURE_PICK} value={feature} onChange={setFeature} />
            <Chips options={COMP_LENGTHS} value={days} onChange={setDays} />
            <Button
              title="Give free access"
              icon="gift"
              busy={busy === 'comp'}
              onPress={() => call('comp', 'comp_client', { p_client: clientId, p_feature: feature, p_days: days || null })}
            />
          </>
        ) : null}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
});
