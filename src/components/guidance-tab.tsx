import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { TOPIC_ICON, usePhaseColors } from '@/components/cycle-ui';
import { AccessChips } from '@/components/paywall';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chips, Empty, ErrorText, Field, Icon, Loading, Notice } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { labelOf, PHASES, TOPICS } from '@/lib/cycle';
import { supabase } from '@/lib/supabase';
import type { CycleGuidance, CyclePhase, CycleTopic } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

/** The team edits the business's cycle-phase guidance (one block per phase and topic); clients read it. */
export function GuidanceTab() {
  const { role } = useAuth();
  const colors = usePhaseColors();
  const [phase, setPhase] = useState<CyclePhase>('menstrual');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(
    async () => must(await supabase.from('cycle_guidance').select('*')) as CycleGuidance[],
    [],
  );

  async function seed() {
    setBusy(true);
    setNote(null);
    const { data: res, error: e } = await supabase.rpc('seed_cycle_guidance');
    setBusy(false);
    if (e) {
      console.error('[guidance] seed_cycle_guidance failed', e);
      return setNote(e.message);
    }
    if (!res.ok) return setNote('Only the owner can add the starter guidance.');
    await reload();
  }

  if (loading && !data) return <Loading />;
  const guidance = data ?? [];

  return (
    <>
      <ThemedText type="small" themeColor="textSecondary">
        What your clients see in their Cycle tab for each phase.
      </ThemedText>
      <ErrorText>{error}</ErrorText>
      {!guidance.length ? (
        <>
          <Empty icon="flower-2">No guidance yet.</Empty>
          {role === 'owner' ? <Button title="Add starter guidance" icon="sparkles" onPress={seed} busy={busy} /> : null}
          <Notice tone="warning">{note}</Notice>
        </>
      ) : null}
      <Chips options={PHASES} value={phase} onChange={setPhase} />
      <View style={[styles.bar, { backgroundColor: colors[phase] }]} />
      {TOPICS.map((t) => (
        <BlockEditor
          key={`${phase}-${t.value}`}
          phase={phase}
          topic={t.value}
          block={guidance.find((g) => g.phase === phase && g.topic === t.value) ?? null}
          onSaved={reload}
        />
      ))}
    </>
  );
}

function BlockEditor({
  phase,
  topic,
  block,
  onSaved,
}: {
  phase: CyclePhase;
  topic: CycleTopic;
  block: CycleGuidance | null;
  onSaved: () => void;
}) {
  const theme = useTheme();
  const [title, setTitle] = useState(block?.title ?? '');
  const [body, setBody] = useState(block?.body ?? '');
  const [access, setAccess] = useState(block?.access ?? 'premium');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null);
  const dirty = title !== (block?.title ?? '') || body !== (block?.body ?? '') || access !== (block?.access ?? 'premium');

  async function save() {
    if (title.trim().length < 2 || !body.trim()) return setNote({ tone: 'warning', text: 'Add a title and some text.' });
    setBusy(true);
    setNote(null);
    const values = { title: title.trim(), body: body.trim(), access };
    const { error } = block
      ? await supabase.from('cycle_guidance').update(values).eq('id', block.id)
      : await supabase.from('cycle_guidance').insert({ phase, topic, ...values });
    setBusy(false);
    if (error) {
      console.error('[guidance] save failed', error);
      return setNote({ tone: 'warning', text: error.message });
    }
    setNote({ tone: 'success', text: 'Saved.' });
    onSaved();
  }

  return (
    <Card>
      <View style={styles.row}>
        <Icon name={TOPIC_ICON[topic]} size={16} color={theme.textSecondary} />
        <ThemedText type="smallBold">
          {labelOf(TOPICS, topic)} · {labelOf(PHASES, phase)}
        </ThemedText>
      </View>
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={80} placeholder="Follicular phase foods" />
      <Field label="Text" value={body} onChangeText={setBody} maxLength={1500} multiline />
      <AccessChips value={access} onChange={setAccess} />
      <Notice tone={note?.tone}>{note?.text}</Notice>
      <Button title="Save" icon="check" variant="secondary" onPress={save} busy={busy} disabled={!dirty} />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  bar: { height: 4, borderRadius: 2 },
});
