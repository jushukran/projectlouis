import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ITEM_TONE } from '@/components/items-tab';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Empty, ErrorText, Loading, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatDateTime, ITEM_STATUS_LABEL } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { Item, ItemStatus, RpcResult } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const REASON: Record<string, string> = {
  not_allowed: 'Only the team can change items.',
  owner_only: 'Only the owner can archive items.',
  not_found: 'This item no longer exists.',
};

/** EXAMPLE detail screen, opened from a list or directly by URL (the header shows Back or Home). */
export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { role } = useAuth();
  const [busy, setBusy] = useState<ItemStatus | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(
    async () => must(await supabase.from('items').select('*').eq('id', id).maybeSingle()) as Item | null,
    [id],
  );

  async function setStatus(status: ItemStatus) {
    setBusy(status);
    setActionError(null);
    // Writes with field limits go through an RPC; expected refusals come back as { ok: false, reason }.
    const { data: result, error } = await supabase.rpc('set_item_status', { p_item: id, p_status: status });
    setBusy(null);
    if (error) {
      console.error('[item] set_item_status failed', error);
      setActionError(error.message);
      return;
    }
    const r = result as RpcResult;
    if (!r.ok) {
      setActionError(REASON[r.reason] ?? r.reason);
      return;
    }
    await reload();
  }

  if (loading && !data) return <Loading />;
  if (!data) {
    return (
      <Screen>
        <ErrorText>{error}</ErrorText>
        <Empty icon="search-x">Item not found, or you don&apos;t have access to it.</Empty>
      </Screen>
    );
  }

  const isTeam = role === 'owner' || role === 'staff';
  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Card>
        <ThemedText type="subtitle">{data.title}</ThemedText>
        <Badge label={ITEM_STATUS_LABEL[data.status]} tone={ITEM_TONE[data.status]} />
        {data.body ? <ThemedText>{data.body}</ThemedText> : null}
        <ThemedText type="small" themeColor="textSecondary">
          Added {formatDateTime(data.created_at)}
          {data.done_at ? ` · done ${formatDateTime(data.done_at)}` : ''}
        </ThemedText>
      </Card>
      <ErrorText>{actionError}</ErrorText>
      {isTeam && data.status !== 'done' ? (
        <Button title="Mark done" icon="check" busy={busy === 'done'} onPress={() => setStatus('done')} />
      ) : null}
      {isTeam && data.status !== 'open' ? (
        <Button title="Reopen" icon="rotate-ccw" variant="secondary" busy={busy === 'open'} onPress={() => setStatus('open')} />
      ) : null}
      {role === 'owner' && data.status !== 'archived' ? (
        <Button title="Archive" icon="archive" variant="secondary" busy={busy === 'archived'} onPress={() => setStatus('archived')} />
      ) : null}
    </Screen>
  );
}
