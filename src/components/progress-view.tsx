import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ClientChallenges } from '@/components/challenges-view';
import { Paywall } from '@/components/paywall';
import { BodyView, GoalsView } from '@/components/progress-body';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Chips, Empty, ErrorText, Field, Loading, Notice, Segmented } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { PREMIUM_REFUSAL, useAccess } from '@/lib/access';
import { useAuth } from '@/lib/auth';
import { dayLabel } from '@/lib/cycle';
import { formatDateTime } from '@/lib/format';
import { SCALE_OPTIONS, SCALES, WORKOUTS, type Scale, type Units } from '@/lib/monitoring';
import { progressMade } from '@/lib/milestones';
import { supabase } from '@/lib/supabase';
import type { CheckIn, Message, WorkoutsDone } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

type Section = 'check_in' | 'goals' | 'body' | 'chat' | 'challenges';

/**
 * Goals, body metrics + photos, weekly check-ins and the coach thread of one client. The client sees their own
 * (Progress tab, plus their Challenges); the team sees a client's on /client/[id]. RLS decides what each can read and write.
 */
export function ProgressView({ clientId, asClient, clientName }: { clientId: string; asClient: boolean; clientName?: string }) {
  const [section, setSection] = useState<Section>('check_in');
  const { access } = useAccess();
  // Behind the paywall a client keeps reading their check-ins and thread but can't add to them.
  const locked = asClient && !access.coaching;
  const { data, error } = useLoad(async () => {
    const r = must(await supabase.from('client_profiles').select('units').eq('user_id', clientId).maybeSingle()) as {
      units: Units;
    } | null;
    return { units: r?.units ?? ('metric' as Units) };
  }, [clientId]);

  return (
    <>
      <Segmented
        options={[
          { value: 'check_in', label: 'Check-in' },
          { value: 'goals', label: 'Goals' },
          { value: 'body', label: 'Body' },
          { value: 'chat', label: 'Chat' },
          ...(asClient ? [{ value: 'challenges' as const, label: 'Challenges' }] : []),
        ]}
        value={section}
        onChange={setSection}
      />
      <ErrorText>{error}</ErrorText>
      {!data ? (
        <Loading />
      ) : section === 'check_in' ? (
        <CheckIns clientId={clientId} asClient={asClient} locked={locked} />
      ) : section === 'goals' ? (
        <GoalsView clientId={clientId} units={data.units} />
      ) : section === 'body' ? (
        <BodyView clientId={clientId} asClient={asClient} units={data.units} />
      ) : section === 'challenges' ? (
        <ClientChallenges userId={clientId} />
      ) : (
        <Thread clientId={clientId} asClient={asClient} clientName={clientName} locked={locked} />
      )}
    </>
  );
}

// ───────────────────────── Weekly check-ins ─────────────────────────

function CheckIns({ clientId, asClient, locked }: { clientId: string; asClient: boolean; locked: boolean }) {
  const [editing, setEditing] = useState(false);
  const { data, error, loading, reload } = useLoad(async () => {
    const [rows, today] = await Promise.all([
      supabase.from('check_ins').select('*').eq('user_id', clientId).order('week_start', { ascending: false }).limit(12),
      supabase.rpc('org_today'),
    ]);
    const day = must(today) as string;
    const dow = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
    const week = new Date(Date.parse(`${day}T12:00:00Z`) - dow * 86400000).toISOString().slice(0, 10);
    return { rows: must(rows) as CheckIn[], week };
  }, [clientId]);

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;
  const current = data.rows.find((r) => r.week_start === data.week) ?? null;

  return (
    <>
      {locked ? (
        <Paywall feature="coaching" />
      ) : asClient && (!current || editing) ? (
        <CheckInForm
          initial={current}
          onDone={async () => {
            setEditing(false);
            await reload();
          }}
          onCancel={current ? () => setEditing(false) : undefined}
        />
      ) : asClient && current && !current.replied_at ? (
        <Notice tone="success">Checked in for this week. You can change it until your coach replies.</Notice>
      ) : null}
      {asClient && !locked && current && !current.replied_at && !editing ? (
        <Button title="Change this week's answers" icon="pencil" variant="secondary" onPress={() => setEditing(true)} />
      ) : null}
      {!asClient && !current ? <Notice tone="warning">No check-in yet this week.</Notice> : null}
      {data.rows.length ? (
        data.rows.map((c) => <CheckInCard key={c.id} checkIn={c} asClient={asClient} onReplied={reload} />)
      ) : (
        <Empty icon="clipboard-check">No check-ins yet.</Empty>
      )}
    </>
  );
}

function CheckInForm({ initial, onDone, onCancel }: { initial: CheckIn | null; onDone: () => void; onCancel?: () => void }) {
  const [answers, setAnswers] = useState<Record<Scale, number | null>>({
    energy: initial?.energy ?? null,
    sleep: initial?.sleep ?? null,
    stress: initial?.stress ?? null,
    mood: initial?.mood ?? null,
    nutrition: initial?.nutrition ?? null,
  });
  const [workouts, setWorkouts] = useState<WorkoutsDone | null>(initial?.workouts ?? null);
  const [note, setNote] = useState(initial?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const complete = SCALES.every((s) => answers[s.key] != null) && workouts != null;

  async function submit() {
    setBusy(true);
    setErr(null);
    const { data, error } = await supabase.rpc('submit_check_in', {
      p_energy: answers.energy,
      p_sleep: answers.sleep,
      p_stress: answers.stress,
      p_mood: answers.mood,
      p_nutrition: answers.nutrition,
      p_workouts: workouts,
      p_note: note.trim() || null,
    });
    setBusy(false);
    if (error) {
      console.error('[monitoring] submit_check_in failed', error);
      return setErr(error.message);
    }
    if (!data.ok) {
      return setErr(
        data.reason === 'replied'
          ? 'Your coach has already replied to this week.'
          : data.reason === 'not_client'
            ? 'Only clients check in.'
            : data.reason === 'premium_required'
              ? PREMIUM_REFUSAL
            : 'Answer every question.',
      );
    }
    progressMade();
    onDone();
  }

  return (
    <Card>
      <ThemedText type="subtitle">This week&apos;s check-in</ThemedText>
      {SCALES.map((s) => (
        <View key={s.key} style={styles.scale}>
          <ThemedText type="smallBold">{s.label}</ThemedText>
          <Chips options={SCALE_OPTIONS} value={answers[s.key]} onChange={(v) => setAnswers({ ...answers, [s.key]: v })} />
          <ThemedText type="small" themeColor="textSecondary">
            1 = {s.low} · 5 = {s.high}
          </ThemedText>
        </View>
      ))}
      <View style={styles.scale}>
        <ThemedText type="smallBold">Planned workouts done</ThemedText>
        <Chips options={WORKOUTS} value={workouts} onChange={setWorkouts} />
      </View>
      <Field label="Anything to add? (optional)" value={note} onChangeText={setNote} multiline maxLength={500} />
      <ErrorText>{err}</ErrorText>
      <Button title="Send check-in" icon="send" onPress={submit} disabled={!complete} busy={busy} />
      {onCancel ? <Button title="Cancel" variant="secondary" onPress={onCancel} disabled={busy} /> : null}
    </Card>
  );
}

function CheckInCard({ checkIn: c, asClient, onReplied }: { checkIn: CheckIn; asClient: boolean; onReplied: () => void }) {
  const [reply, setReply] = useState(c.coach_reply ?? '');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setErr(null);
    const { data, error } = await supabase.rpc('reply_check_in', { p_check_in: c.id, p_reply: reply });
    setBusy(false);
    if (error) {
      console.error('[monitoring] reply_check_in failed', error);
      return setErr(error.message);
    }
    if (!data.ok) return setErr(data.reason === 'invalid' ? 'Write a reply first.' : 'Could not reply to this check-in.');
    setOpen(false);
    onReplied();
  }

  return (
    <Card>
      <View style={styles.row}>
        <ThemedText type="smallBold" style={styles.flex}>
          Week of {dayLabel(c.week_start)}
        </ThemedText>
        <Badge label={c.replied_at ? 'Replied' : 'Awaiting reply'} tone={c.replied_at ? 'success' : 'warning'} />
      </View>
      <ThemedText type="small">
        {SCALES.map((s) => `${s.label} ${c[s.key]}/5`).join(' · ')}
        {` · Workouts: ${WORKOUTS.find((w) => w.value === c.workouts)?.label.toLowerCase()}`}
      </ThemedText>
      {c.note ? <ThemedText type="small">“{c.note}”</ThemedText> : null}
      {c.coach_reply && !open ? (
        <View style={styles.reply}>
          <ThemedText type="smallBold">Coach</ThemedText>
          <ThemedText type="small">{c.coach_reply}</ThemedText>
        </View>
      ) : null}
      {!asClient && open ? (
        <>
          <Field label="Reply" value={reply} onChangeText={setReply} multiline maxLength={1000} />
          <ErrorText>{err}</ErrorText>
          <Button title="Send reply" icon="send" onPress={send} disabled={!reply.trim()} busy={busy} />
          <Button title="Cancel" variant="secondary" onPress={() => setOpen(false)} disabled={busy} />
        </>
      ) : !asClient ? (
        <Button
          title={c.coach_reply ? 'Edit reply' : 'Reply'}
          icon="message-square"
          variant="secondary"
          onPress={() => setOpen(true)}
        />
      ) : null}
    </Card>
  );
}

// ───────────────────────── Messages ─────────────────────────

function Thread({
  clientId,
  asClient,
  clientName,
  locked,
}: {
  clientId: string;
  asClient: boolean;
  clientName?: string;
  locked: boolean;
}) {
  const { session } = useAuth();
  const me = session?.user.id;
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(
    async () =>
      must(
        await supabase.from('messages').select('*').eq('client_id', clientId).order('created_at', { ascending: false }).limit(100),
      ) as Message[],
    [clientId],
  );

  async function send() {
    setBusy(true);
    setErr(null);
    const { data: res, error: rpcError } = await supabase.rpc('send_message', {
      p_client: asClient ? null : clientId,
      p_body: body,
    });
    setBusy(false);
    if (rpcError) {
      console.error('[monitoring] send_message failed', rpcError);
      return setErr(rpcError.message);
    }
    if (!res.ok) {
      return setErr(
        res.reason === 'invalid'
          ? 'Write a message first.'
          : res.reason === 'premium_required'
            ? PREMIUM_REFUSAL
            : 'Could not send this message.',
      );
    }
    setBody('');
    await reload();
  }

  if (loading && !data) return <Loading />;
  const rows = [...(data ?? [])].reverse();
  const who = (m: Message) =>
    m.sender_id === me ? 'You' : m.sender_id === clientId ? (clientName ?? 'Client') : 'Coach';

  return (
    <>
      <ErrorText>{error}</ErrorText>
      {rows.length ? (
        rows.map((m) => (
          <View key={m.id} style={[styles.bubbleRow, m.sender_id === me && styles.mine]}>
            <Card style={styles.bubble}>
              <ThemedText type="smallBold">{who(m)}</ThemedText>
              <ThemedText type="small">{m.body}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {formatDateTime(m.created_at)}
              </ThemedText>
            </Card>
          </View>
        ))
      ) : (
        <Empty icon="message-circle">
          {asClient ? 'Questions for your coach? Send a message.' : 'No messages yet.'}
        </Empty>
      )}
      {locked ? (
        <Paywall feature="coaching" />
      ) : (
        <>
          <Field label="Message" value={body} onChangeText={setBody} multiline maxLength={2000} />
          <ErrorText>{err}</ErrorText>
          <Button title="Send" icon="send" onPress={send} disabled={!body.trim()} busy={busy} />
        </>
      )}
      <Button title="Refresh" icon="refresh-cw" variant="secondary" onPress={reload} disabled={busy} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  scale: { gap: Spacing.one },
  reply: { gap: Spacing.half, paddingTop: Spacing.one },
  bubbleRow: { flexDirection: 'row', justifyContent: 'flex-start' },
  mine: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '85%' },
});
