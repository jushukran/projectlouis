import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Empty, ErrorText, Field, Loading, Segmented, type Tone } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { formatDay, ITEM_STATUS_LABEL } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { Item, ItemStatus } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

export const ITEM_TONE: Record<ItemStatus, Tone> = { open: 'info', done: 'success', archived: 'neutral' };

type Filter = 'open' | 'done' | 'all';

/**
 * EXAMPLE feature screen: a list of the business's items. RLS decides what each role sees (the team: all;
 * customers: items addressed to them), so the query is the same for everyone. Rename/replace for your app.
 */
export function ItemsTab() {
  const { role } = useAuth();
  const isTeam = role === 'owner' || role === 'staff';
  const [filter, setFilter] = useState<Filter>('open');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const { data, error, loading, reload } = useLoad(async () => {
    let q = supabase.from('items').select('*').order('created_at', { ascending: false });
    if (filter !== 'all') q = q.eq('status', filter);
    return must(await q) as Item[];
  }, [filter]);

  async function add() {
    setBusy(true);
    setAddError(null);
    const { error } = await supabase.from('items').insert({ title: title.trim() });
    setBusy(false);
    if (error) {
      console.error('[items] insert failed', error);
      setAddError(error.message);
      return;
    }
    setTitle('');
    await reload();
  }

  return (
    <>
      {isTeam ? (
        <Card>
          <Field label="New item" value={title} onChangeText={setTitle} placeholder="What needs doing?" />
          <ErrorText>{addError}</ErrorText>
          <Button title="Add" icon="plus" disabled={!title.trim()} busy={busy} onPress={add} />
        </Card>
      ) : null}
      <Segmented
        options={[
          { value: 'open', label: 'Open' },
          { value: 'done', label: 'Done' },
          { value: 'all', label: 'All' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <ErrorText>{error}</ErrorText>
      {loading && !data ? (
        <Loading />
      ) : data?.length ? (
        data.map((item) => (
          <Card key={item.id} onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}>
            <View style={styles.row}>
              <ThemedText type="smallBold" style={styles.flex} numberOfLines={1}>
                {item.title}
              </ThemedText>
              <Badge label={ITEM_STATUS_LABEL[item.status]} tone={ITEM_TONE[item.status]} />
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              Added {formatDay(item.created_at)}
            </ThemedText>
          </Card>
        ))
      ) : (
        <Empty icon="list-checks">{isTeam ? 'Nothing here yet. Add the first item above.' : 'Nothing for you yet.'}</Empty>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
