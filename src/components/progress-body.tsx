import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Chips, Empty, ErrorText, Field, Heading, Loading, Sheet } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { dayLabel, localDate } from '@/lib/cycle';
import {
  addProgressPhoto,
  currentOf,
  deleteProgressPhoto,
  formatValue,
  fromDisplay,
  GOAL_METRICS,
  kindOf,
  MEASURES,
  parseNum,
  photoUrls,
  POSES,
  progressOf,
  toDisplay,
  unitLabel,
  type Units,
} from '@/lib/monitoring';
import { progressMade } from '@/lib/milestones';
import { supabase } from '@/lib/supabase';
import type { BodyMetrics, ClientGoal, GoalMetric, PhotoPose, ProgressPhoto } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const SUGGESTED_TITLE: Record<GoalMetric, string> = {
  weight: 'Reach my goal weight',
  body_fat: 'Lower my body fat',
  waist: 'Trim my waist',
  lift: '',
  habit: '',
  custom: '',
};

// ───────────────────────── Goals ─────────────────────────

/** A client's goals. The client and the team both add and edit (RLS: own / clients of the business). */
export function GoalsView({ clientId, units }: { clientId: string; units: Units }) {
  const [editing, setEditing] = useState<ClientGoal | 'new' | null>(null);
  const { data, error, loading, reload } = useLoad(async () => {
    const [goals, latest] = await Promise.all([
      supabase.from('goals').select('*').eq('user_id', clientId).order('created_at', { ascending: false }),
      supabase.from('body_metrics').select('*').eq('user_id', clientId).order('measured_on', { ascending: false }).limit(30),
    ]);
    const rows = must(latest) as BodyMetrics[];
    // The latest value of each column (a day may log only some measurements).
    const merged = rows.length
      ? (Object.fromEntries(
          Object.keys(rows[0]).map((k) => [k, rows.find((r) => r[k as keyof BodyMetrics] != null)?.[k as keyof BodyMetrics] ?? null]),
        ) as BodyMetrics)
      : null;
    return { goals: must(goals) as ClientGoal[], latest: merged };
  }, [clientId]);

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  return (
    <>
      <Sheet visible={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add a goal' : 'Edit goal'}>
        {editing ? (
          <GoalForm
            clientId={clientId}
            units={units}
            goal={editing === 'new' ? null : editing}
            onDone={async () => {
              setEditing(null);
              await reload();
            }}
          />
        ) : null}
      </Sheet>
      <Button title="Add a goal" icon="plus" onPress={() => setEditing('new')} />
      {data.goals.length ? (
        data.goals.map((g) => {
          const kind = kindOf(g.metric);
          const current = currentOf(g, data.latest);
          const p = progressOf(g, current);
          return (
            <Card key={g.id}>
              <View style={styles.row}>
                <ThemedText type="smallBold" style={styles.flex}>
                  {g.title}
                </ThemedText>
                {g.status !== 'active' ? (
                  <Badge label={g.status === 'achieved' ? 'Achieved' : 'Dropped'} tone={g.status === 'achieved' ? 'success' : 'neutral'} />
                ) : null}
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {g.start_value != null ? `From ${formatValue(g.start_value, kind, units, g.unit)} · ` : ''}
                Now {formatValue(current, kind, units, g.unit)} · Target {formatValue(g.target_value, kind, units, g.unit)}
              </ThemedText>
              {p != null ? <ProgressBar value={p} /> : null}
              <Button title="Edit" icon="pencil" variant="secondary" onPress={() => setEditing(g)} />
            </Card>
          );
        })
      ) : (
        <Empty icon="target">No goals yet.</Empty>
      )}
    </>
  );
}

function ProgressBar({ value }: { value: number }) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={[styles.track, { backgroundColor: theme.backgroundElement }]}>
      <View style={[styles.fill, { width: `${Math.round(value * 100)}%`, backgroundColor: theme.primary }]} />
    </View>
  );
}

function GoalForm({ clientId, units, goal, onDone }: { clientId: string; units: Units; goal: ClientGoal | null; onDone: () => void }) {
  const [metric, setMetric] = useState<GoalMetric>(goal?.metric ?? 'weight');
  const kind = kindOf(metric);
  const show = (v: number | null | undefined) => (v == null ? '' : String(toDisplay(v, kindOf(goal?.metric ?? metric), units)));
  const [title, setTitle] = useState(goal?.title ?? SUGGESTED_TITLE.weight);
  const [unit, setUnit] = useState(goal?.unit ?? '');
  const [start, setStart] = useState(show(goal?.start_value));
  const [target, setTarget] = useState(show(goal?.target_value));
  const [current, setCurrent] = useState(show(goal?.current_value));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fromBody = metric === 'weight' || metric === 'body_fat' || metric === 'waist';
  const nums = [parseNum(start), parseNum(target), fromBody ? null : parseNum(current)];
  const valid =
    title.trim().length >= 2 && nums[1] != null && nums.every((n) => n == null || (Number.isFinite(n) && n >= 0)) &&
    (metric !== 'custom' || unit.trim().length > 0);

  async function save(status?: ClientGoal['status']) {
    setBusy(true);
    setErr(null);
    const row = {
      title: title.trim(),
      metric,
      unit: metric === 'custom' ? unit.trim() : null,
      start_value: fromDisplay(nums[0], kind, units),
      target_value: fromDisplay(nums[1], kind, units),
      current_value: fromBody ? null : fromDisplay(nums[2], kind, units),
      ...(status ? { status } : {}),
    };
    const { error } = goal
      ? await supabase.from('goals').update(row).eq('id', goal.id)
      : await supabase.from('goals').insert({ ...row, user_id: clientId });
    setBusy(false);
    if (error) {
      console.error('[monitoring] saving a goal failed', error);
      return setErr(error.code === '23514' ? 'Check the numbers.' : error.message);
    }
    if (status === 'achieved') progressMade();
    onDone();
  }

  async function remove() {
    if (!goal) return;
    setBusy(true);
    const { error } = await supabase.from('goals').delete().eq('id', goal.id);
    setBusy(false);
    if (error) {
      console.error('[monitoring] deleting a goal failed', error);
      return setErr(error.message);
    }
    onDone();
  }

  const u = unitLabel(kind, units, unit);
  return (
    <Card>
      <ThemedText type="subtitle">{goal ? 'Edit goal' : 'New goal'}</ThemedText>
      <Chips
        options={GOAL_METRICS}
        value={metric}
        onChange={(m) => {
          if (!goal && (!title.trim() || title === SUGGESTED_TITLE[metric])) setTitle(SUGGESTED_TITLE[m]);
          setMetric(m);
        }}
      />
      <Field
        label="ClientGoal"
        value={title}
        onChangeText={setTitle}
        maxLength={80}
        placeholder={metric === 'lift' ? 'e.g. Squat 60 kg' : metric === 'habit' ? 'e.g. Walk 10k steps' : ''}
      />
      {metric === 'custom' ? <Field label="Unit" value={unit} onChangeText={setUnit} maxLength={12} placeholder="e.g. litres" /> : null}
      <View style={styles.row}>
        <View style={styles.flex}>
          <Field label={`Start (${u})`} value={start} onChangeText={setStart} keyboardType="decimal-pad" />
        </View>
        <View style={styles.flex}>
          <Field label={`Target (${u})`} value={target} onChangeText={setTarget} keyboardType="decimal-pad" />
        </View>
      </View>
      {fromBody ? (
        <ThemedText type="small" themeColor="textSecondary">
          Progress follows the latest body measurement.
        </ThemedText>
      ) : (
        <Field label={`Now (${u})`} value={current} onChangeText={setCurrent} keyboardType="decimal-pad" />
      )}
      <ErrorText>{err}</ErrorText>
      <Button title="Save" icon="check" onPress={() => save()} disabled={!valid} busy={busy} />
      {goal && goal.status === 'active' ? (
        <>
          <Button title="Mark achieved" icon="trophy" variant="secondary" onPress={() => save('achieved')} disabled={!valid || busy} />
          <Button title="Drop this goal" icon="circle-off" variant="secondary" onPress={() => save('dropped')} disabled={!valid || busy} />
        </>
      ) : goal ? (
        <Button title="Make active again" icon="rotate-ccw" variant="secondary" onPress={() => save('active')} disabled={!valid || busy} />
      ) : null}
      <Button title="Cancel" variant="secondary" onPress={onDone} disabled={busy} />
      {goal ? <Button title="Delete" icon="trash-2" variant="danger" onPress={remove} disabled={busy} /> : null}
    </Card>
  );
}

// ───────────────────────── Body metrics + photos ─────────────────────────

type MetricKey = 'weight_kg' | 'body_fat_pct' | 'waist_cm' | 'hips_cm' | 'chest_cm' | 'arm_cm' | 'thigh_cm';
const FIELDS: readonly { key: MetricKey; label: string; kind: 'mass' | 'percent' | 'length' }[] = [
  { key: 'weight_kg', label: 'Weight', kind: 'mass' },
  { key: 'body_fat_pct', label: 'Body fat', kind: 'percent' },
  ...MEASURES.map((m) => ({ key: m.key as MetricKey, label: m.label, kind: 'length' as const })),
];

/** Measurements over time (trend), the log form (client) and progress photos. */
export function BodyView({ clientId, asClient, units }: { clientId: string; asClient: boolean; units: Units }) {
  const [logging, setLogging] = useState(false);
  const { data, error, loading, reload } = useLoad(
    async () =>
      must(
        await supabase.from('body_metrics').select('*').eq('user_id', clientId).order('measured_on', { ascending: false }).limit(60),
      ) as BodyMetrics[],
    [clientId],
  );

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  return (
    <>
      {asClient && logging ? (
        <MetricsForm
          units={units}
          existing={data}
          onDone={async () => {
            setLogging(false);
            await reload();
          }}
        />
      ) : asClient ? (
        <Button title="Log measurements" icon="ruler" onPress={() => setLogging(true)} />
      ) : null}
      <Heading>Trends</Heading>
      {data.length ? (
        FIELDS.map((f) => <Trend key={f.key} field={f} rows={data} units={units} />)
      ) : (
        <Empty icon="ruler">No measurements yet.</Empty>
      )}
      <Photos clientId={clientId} asClient={asClient} />
    </>
  );
}

/** The last 12 values of one measurement as bars, with the change since the first of them. */
function Trend({ field, rows, units }: { field: (typeof FIELDS)[number]; rows: BodyMetrics[]; units: Units }) {
  const theme = useTheme();
  const points = rows
    .filter((r) => r[field.key] != null)
    .slice(0, 12)
    .reverse()
    .map((r) => ({ day: r.measured_on, v: toDisplay(r[field.key] as number, field.kind, units) as number }));
  if (!points.length) return null;
  const min = Math.min(...points.map((p) => p.v));
  const max = Math.max(...points.map((p) => p.v));
  const last = points[points.length - 1];
  const delta = Math.round((last.v - points[0].v) * 10) / 10;
  const u = unitLabel(field.kind, units);
  return (
    <Card>
      <View style={styles.row}>
        <ThemedText type="smallBold" style={styles.flex}>
          {field.label}
        </ThemedText>
        <ThemedText type="smallBold">{field.kind === 'percent' ? `${last.v}%` : `${last.v} ${u}`}</ThemedText>
      </View>
      {points.length > 1 ? (
        <>
          <View style={styles.bars} accessibilityLabel={`${field.label}: ${points.map((p) => p.v).join(', ')}`}>
            {points.map((p, i) => (
              <View
                key={p.day}
                style={[
                  styles.bar,
                  {
                    height: 8 + (max > min ? ((p.v - min) / (max - min)) * 40 : 20),
                    backgroundColor: i === points.length - 1 ? theme.primary : theme.backgroundElement,
                  },
                ]}
              />
            ))}
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {delta === 0 ? 'No change' : `${delta > 0 ? '+' : '−'}${Math.abs(delta)}${field.kind === 'percent' ? '%' : ` ${u}`}`} since{' '}
            {dayLabel(points[0].day)}
          </ThemedText>
        </>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          {dayLabel(last.day)}
        </ThemedText>
      )}
    </Card>
  );
}

function MetricsForm({ units, existing, onDone }: { units: Units; existing: BodyMetrics[]; onDone: () => void }) {
  const today = localDate(new Date());
  const row = existing.find((r) => r.measured_on === today);
  const [values, setValues] = useState<Record<MetricKey, string>>(
    () =>
      Object.fromEntries(
        FIELDS.map((f) => [f.key, row?.[f.key] != null ? String(toDisplay(row[f.key] as number, f.kind, units)) : '']),
      ) as Record<MetricKey, string>,
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const parsed = Object.fromEntries(FIELDS.map((f) => [f.key, fromDisplay(parseNum(values[f.key]), f.kind, units)])) as Record<
    MetricKey,
    number | null
  >;
  const valid = Object.values(parsed).every((n) => n == null || Number.isFinite(n));

  async function save() {
    setBusy(true);
    setErr(null);
    const { data, error } = await supabase.rpc('log_body_metrics', {
      p_day: today,
      p_weight_kg: parsed.weight_kg,
      p_body_fat_pct: parsed.body_fat_pct,
      p_waist_cm: parsed.waist_cm,
      p_hips_cm: parsed.hips_cm,
      p_chest_cm: parsed.chest_cm,
      p_arm_cm: parsed.arm_cm,
      p_thigh_cm: parsed.thigh_cm,
    });
    setBusy(false);
    if (error) {
      console.error('[monitoring] log_body_metrics failed', error);
      return setErr(error.message);
    }
    if (!data.ok) {
      const f = FIELDS.find((x) => x.key === data.field);
      return setErr(f ? `Check ${f.label.toLowerCase()}: that number looks off.` : 'Check the numbers.');
    }
    onDone();
  }

  return (
    <Card>
      <ThemedText type="subtitle">Today&apos;s measurements</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Fill in any you measured. Leave the rest empty.
      </ThemedText>
      <View style={styles.grid}>
        {FIELDS.map((f) => (
          <View key={f.key} style={styles.cell}>
            <Field
              label={`${f.label} (${unitLabel(f.kind, units)})`}
              value={values[f.key]}
              onChangeText={(t) => setValues({ ...values, [f.key]: t })}
              keyboardType="decimal-pad"
            />
          </View>
        ))}
      </View>
      <ErrorText>{err}</ErrorText>
      <Button title="Save" icon="check" onPress={save} disabled={!valid} busy={busy} />
      <Button title="Cancel" variant="secondary" onPress={onDone} disabled={busy} />
    </Card>
  );
}

function Photos({ clientId, asClient }: { clientId: string; asClient: boolean }) {
  const { org } = useAuth();
  const [pose, setPose] = useState<PhotoPose>('front');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(async () => {
    const rows = must(
      await supabase.from('progress_photos').select('*').eq('user_id', clientId).order('taken_on', { ascending: false }).limit(24),
    ) as ProgressPhoto[];
    return { rows, urls: await photoUrls(rows.map((r) => r.file_path)) };
  }, [clientId]);

  async function add() {
    if (!org) return;
    setBusy(true);
    setErr(null);
    try {
      if (await addProgressPhoto(org.id, clientId, localDate(new Date()), pose)) await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(p: ProgressPhoto) {
    setBusy(true);
    setErr(null);
    try {
      await deleteProgressPhoto(p.id, p.file_path);
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Heading>Progress photos</Heading>
      {asClient ? (
        <Card>
          <ThemedText type="small" themeColor="textSecondary">
            Private: only you and your coach can see them.
          </ThemedText>
          <Chips options={POSES} value={pose} onChange={setPose} />
          <Button title="Add a photo" icon="camera" onPress={add} busy={busy} />
        </Card>
      ) : null}
      <ErrorText>{err ?? error}</ErrorText>
      {loading && !data ? (
        <Loading />
      ) : data?.rows.length ? (
        <View style={styles.grid}>
          {data.rows.map((p) => (
            <View key={p.id} style={styles.photoCell}>
              {data.urls.has(p.file_path) ? (
                <Image source={{ uri: data.urls.get(p.file_path) ?? undefined }} style={styles.photo} contentFit="cover" />
              ) : (
                <View style={styles.photo} />
              )}
              <ThemedText type="small" themeColor="textSecondary">
                {dayLabel(p.taken_on)} · {POSES.find((x) => x.value === p.pose)?.label}
              </ThemedText>
              {asClient ? <Button title="Delete" icon="trash-2" variant="secondary" onPress={() => remove(p)} disabled={busy} /> : null}
            </View>
          ))}
        </View>
      ) : (
        <Empty icon="image">No photos yet.</Empty>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  track: { height: 10, borderRadius: Radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: Radius.pill },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.one, height: 52 },
  bar: { flex: 1, borderRadius: Spacing.one },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  cell: { flexBasis: '45%', flexGrow: 1 },
  photoCell: { flexBasis: '45%', flexGrow: 1, gap: Spacing.one },
  photo: { width: '100%', aspectRatio: 3 / 4, borderRadius: Radius.md },
});
