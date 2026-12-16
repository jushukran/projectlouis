import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Chips, Empty, ErrorText, Field, Loading, MultiChips, Notice, Segmented, type Tone } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import {
  CHALLENGE_AUDIENCES,
  CHALLENGE_REFUSAL,
  challengeStatus,
  endOf,
  LENGTHS,
  METRICS,
  scoreLabel,
  startChoices,
  STATUS_LABEL,
  type ChallengeStatus,
} from '@/lib/challenges';
import { dayLabel, daysBetween } from '@/lib/cycle';
import { supabase } from '@/lib/supabase';
import type { Challenge, ChallengeAudience, ChallengeMetric, LeaderboardRow, OrgPerson } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const STATUS_TONE: Record<ChallengeStatus, Tone> = { draft: 'warning', upcoming: 'info', live: 'success', ended: 'neutral' };

function metricOf(m: ChallengeMetric) {
  return METRICS.find((x) => x.value === m)!;
}

function dates(c: Challenge) {
  return `${dayLabel(c.starts_on)} – ${dayLabel(c.ends_on)}`;
}

async function today() {
  return must(await supabase.rpc('org_today')) as string;
}

// ───────────────────────── Leaderboard (both roles) ─────────────────────────

function Leaderboard({ challenge }: { challenge: Challenge }) {
  const { data, error, loading } = useLoad(
    async () => must(await supabase.rpc('challenge_leaderboard', { p_challenge: challenge.id })) as LeaderboardRow[],
    [challenge.id],
  );
  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;
  if (!data.length) return <ThemedText type="small" themeColor="textSecondary">No one has joined yet.</ThemedText>;
  return (
    <View style={styles.board}>
      {data.map((r, i) => (
        <View key={r.user_id ?? `${r.rank}-${i}`} style={styles.row}>
          <ThemedText type="smallBold" style={styles.rank}>
            {r.rank}
          </ThemedText>
          <ThemedText type={r.is_me ? 'smallBold' : 'small'} style={styles.flex} numberOfLines={1}>
            {r.is_me ? `${r.name} (you)` : r.name}
          </ThemedText>
          <ThemedText type="smallBold">{scoreLabel(challenge.metric, r.score)}</ThemedText>
        </View>
      ))}
    </View>
  );
}

// ───────────────────────── Client: join, tick, leaderboard ─────────────────────────

/** The client's challenges (Progress tab → Challenges). RLS shows those published to them. */
export function ClientChallenges({ userId }: { userId: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(async () => {
    const [rows, joined, ticks, privacy, day] = await Promise.all([
      supabase.from('challenges').select('*').order('starts_on', { ascending: false }),
      supabase.from('challenge_participants').select('challenge_id').eq('user_id', userId),
      supabase.from('challenge_ticks').select('challenge_id, day').eq('user_id', userId),
      supabase.from('leaderboard_privacy').select('hide_name').eq('user_id', userId).maybeSingle(),
      today(),
    ]);
    return {
      rows: must(rows) as Challenge[],
      joined: new Set((must(joined) as { challenge_id: string }[]).map((j) => j.challenge_id)),
      ticks: must(ticks) as { challenge_id: string; day: string }[],
      hidden: !!(must(privacy) as { hide_name: boolean } | null)?.hide_name,
      today: day,
    };
  }, [userId]);

  async function call(fn: string, args: Record<string, unknown>, key: string) {
    setBusy(key);
    setNote(null);
    const { data: res, error: e } = await supabase.rpc(fn, args);
    setBusy(null);
    if (e) {
      console.error(`[challenges] ${fn} failed`, args, e);
      return setNote(e.message);
    }
    if (!res.ok) setNote(CHALLENGE_REFUSAL[res.reason] ?? res.reason);
    await reload();
  }

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  return (
    <>
      <ThemedText type="smallBold">On leaderboards, show</ThemedText>
      <Chips
        options={[
          { value: 'shown', label: 'My first name' },
          { value: 'hidden', label: '“A member”' },
        ]}
        value={data.hidden ? 'hidden' : 'shown'}
        onChange={(v) => call('set_leaderboard_privacy', { p_hide: v === 'hidden' }, 'privacy')}
      />
      <Notice tone="warning">{note}</Notice>
      {data.rows.length ? (
        data.rows.map((c) => {
          const status = challengeStatus(c, data.today);
          const joined = data.joined.has(c.id);
          const tickedToday = data.ticks.some((t) => t.challenge_id === c.id && t.day === data.today);
          const days = data.ticks.filter((t) => t.challenge_id === c.id).length;
          return (
            <Card key={c.id}>
              <View style={styles.row}>
                <ThemedText type="smallBold" style={styles.flex} numberOfLines={2}>
                  {c.title}
                </ThemedText>
                {joined ? <Badge label="Joined" tone="info" /> : null}
                <Badge label={STATUS_LABEL[status]} tone={STATUS_TONE[status]} />
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {metricOf(c.metric).label} · {dates(c)}
              </ThemedText>
              {c.description ? <ThemedText type="small">{c.description}</ThemedText> : null}
              {joined && c.metric === 'habit' && status === 'live' ? (
                <Button
                  title={tickedToday ? `Done today · ${scoreLabel('habit', days)}` : 'Done today'}
                  icon={tickedToday ? 'check-check' : 'check'}
                  variant="accent"
                  disabled={tickedToday}
                  busy={busy === `tick-${c.id}`}
                  onPress={() => call('tick_challenge', { p_challenge: c.id }, `tick-${c.id}`)}
                />
              ) : null}
              {status !== 'ended' ? (
                joined ? (
                  <Button
                    title="Leave"
                    icon="log-out"
                    variant="secondary"
                    busy={busy === `leave-${c.id}`}
                    onPress={() => call('leave_challenge', { p_challenge: c.id }, `leave-${c.id}`)}
                  />
                ) : (
                  <Button
                    title="Join"
                    icon="flag"
                    busy={busy === `join-${c.id}`}
                    onPress={() => call('join_challenge', { p_challenge: c.id }, `join-${c.id}`)}
                  />
                )
              ) : null}
              <Button
                title={open === c.id ? 'Hide leaderboard' : 'Leaderboard'}
                icon="trophy"
                variant="secondary"
                onPress={() => setOpen(open === c.id ? null : c.id)}
              />
              {open === c.id ? <Leaderboard challenge={c} /> : null}
            </Card>
          );
        })
      ) : (
        <Empty icon="trophy">No challenges yet. Your coach will post them here.</Empty>
      )}
    </>
  );
}

// ───────────────────────── Team: create, publish, results ─────────────────────────

type TeamRow = Challenge & { challenge_participants: { count: number }[] };

/** The team's challenges (Programs tab → Challenges). */
export function TeamChallenges() {
  const [editing, setEditing] = useState<Challenge | 'new' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(async () => {
    const [rows, day] = await Promise.all([
      supabase.from('challenges').select('*, challenge_participants(count)').order('starts_on', { ascending: false }),
      today(),
    ]);
    return { rows: must(rows) as TeamRow[], today: day };
  }, []);

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;
  const done = () => (setEditing(null), reload());

  return (
    <>
      {editing === 'new' ? (
        <Card>
          <ChallengeForm challenge={null} today={data.today} onDone={done} />
        </Card>
      ) : (
        <Button title="New challenge" icon="plus" onPress={() => setEditing('new')} />
      )}
      {data.rows.length ? (
        data.rows.map((c) => {
          const status = challengeStatus(c, data.today);
          const n = c.challenge_participants[0]?.count ?? 0;
          return (
            <Card key={c.id}>
              {editing !== 'new' && editing?.id === c.id ? (
                <ChallengeForm challenge={c} today={data.today} onDone={done} />
              ) : (
                <>
                  <View style={styles.row}>
                    <ThemedText type="smallBold" style={styles.flex} numberOfLines={2}>
                      {c.title}
                    </ThemedText>
                    <Badge label={STATUS_LABEL[status]} tone={STATUS_TONE[status]} />
                  </View>
                  <ThemedText type="small" themeColor="textSecondary">
                    {[metricOf(c.metric).label, dates(c), `${n} joined`].join(' · ')}
                  </ThemedText>
                  <View style={styles.row}>
                    <View style={styles.flex}>
                      <Button title="Edit" icon="pencil" variant="secondary" onPress={() => setEditing(c)} />
                    </View>
                    <View style={styles.flex}>
                      <Button
                        title={open === c.id ? 'Hide' : 'Leaderboard'}
                        icon="trophy"
                        variant="secondary"
                        onPress={() => setOpen(open === c.id ? null : c.id)}
                      />
                    </View>
                  </View>
                  {open === c.id ? <Leaderboard challenge={c} /> : null}
                </>
              )}
            </Card>
          );
        })
      ) : (
        <Empty icon="trophy">No challenges yet. Create one, then publish it to your clients.</Empty>
      )}
    </>
  );
}

function ChallengeForm({ challenge, today: day, onDone }: { challenge: Challenge | null; today: string; onDone: () => void }) {
  const [title, setTitle] = useState(challenge?.title ?? '');
  const [description, setDescription] = useState(challenge?.description ?? '');
  const [metric, setMetric] = useState<ChallengeMetric>(challenge?.metric ?? 'workouts');
  const [start, setStart] = useState(challenge?.starts_on ?? day);
  const [length, setLength] = useState<number>(challenge ? daysBetween(challenge.starts_on, challenge.ends_on) + 1 : 14);
  const [audience, setAudience] = useState<ChallengeAudience>(challenge?.audience ?? 'draft');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data: people } = useLoad(async () => {
    const clients = must(await supabase.from('org_people').select('*').eq('role', 'customer').order('full_name')) as OrgPerson[];
    const shares = challenge
      ? (must(await supabase.from('challenge_shares').select('user_id').eq('challenge_id', challenge.id)) as { user_id: string }[])
      : [];
    return { clients, shared: shares.map((s) => s.user_id) };
  }, [challenge?.id ?? null]);
  const chosen = picked ?? people?.shared ?? [];

  const starts = startChoices(day);
  if (!starts.some((s) => s.value === start)) starts.unshift({ value: start, label: dayLabel(start) });
  const lengths = LENGTHS.map((n) => ({ value: n as number, label: `${n} days` }));
  if (!lengths.some((l) => l.value === length)) lengths.unshift({ value: length, label: `${length} days` });
  const ends = endOf(start, length);
  const valid = title.trim().length >= 2 && (audience !== 'selected' || chosen.length > 0);

  async function save(fields: Partial<Challenge> = {}) {
    setBusy(true);
    setErr(null);
    const row = {
      title: title.trim(),
      description: description.trim() || null,
      metric,
      starts_on: start,
      ends_on: ends,
      audience,
      ...fields,
    };
    try {
      const id = challenge
        ? (must(await supabase.from('challenges').update(row).eq('id', challenge.id).select('id').single()) as { id: string }).id
        : (must(await supabase.from('challenges').insert(row).select('id').single()) as { id: string }).id;
      // Shares: replace with the current pick (none unless the audience is "selected").
      must(await supabase.from('challenge_shares').delete().eq('challenge_id', id).select('id'));
      if (row.audience === 'selected' && chosen.length) {
        must(
          await supabase
            .from('challenge_shares')
            .insert(chosen.map((user_id) => ({ challenge_id: id, user_id })))
            .select('id'),
        );
      }
      onDone();
    } catch (e) {
      console.error('[challenges] save failed', challenge?.id, e);
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  async function remove() {
    if (!challenge) return;
    setBusy(true);
    setErr(null);
    try {
      must(await supabase.from('challenges').delete().eq('id', challenge.id).select('id'));
      onDone();
    } catch (e) {
      console.error('[challenges] delete failed', challenge.id, e);
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  const live = challenge && challengeStatus(challenge, day) === 'live';
  return (
    <>
      <ThemedText type="subtitle">{challenge ? 'Edit challenge' : 'New challenge'}</ThemedText>
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={80} placeholder="14-day move streak" />
      <Field label="Description" value={description} onChangeText={setDescription} maxLength={500} multiline hint="Optional" />
      <ThemedText type="smallBold">What counts</ThemedText>
      <Chips options={METRICS} value={metric} onChange={setMetric} />
      <ThemedText type="smallBold">Starts</ThemedText>
      <Chips options={starts} value={start} onChange={setStart} />
      <ThemedText type="smallBold">Length</ThemedText>
      <Chips options={lengths} value={length} onChange={setLength} />
      <ThemedText type="small" themeColor="textSecondary">
        {dayLabel(start)} – {dayLabel(ends)} (your business&apos;s time zone)
      </ThemedText>
      <ThemedText type="smallBold">Who can join</ThemedText>
      <Segmented options={CHALLENGE_AUDIENCES} value={audience} onChange={setAudience} />
      {audience === 'selected' ? (
        people?.clients.length ? (
          <MultiChips
            options={people.clients.map((p) => ({ value: p.id, label: p.full_name || p.email }))}
            value={chosen}
            onChange={setPicked}
          />
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            No clients yet.
          </ThemedText>
        )
      ) : null}
      <ErrorText>{err}</ErrorText>
      <Button title="Save" icon="check" onPress={() => save()} disabled={!valid} busy={busy} />
      {live ? (
        <Button title="End today" icon="flag" variant="secondary" onPress={() => save({ ends_on: day })} busy={busy} />
      ) : null}
      {challenge ? <Button title="Delete" icon="trash-2" variant="danger" onPress={remove} busy={busy} /> : null}
      <Button title="Cancel" variant="secondary" onPress={onDone} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  rank: { width: 24 },
  board: { gap: Spacing.two },
});
