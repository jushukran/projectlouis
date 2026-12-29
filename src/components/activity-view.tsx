import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { HealthView } from '@/components/health-view';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Chips, Empty, ErrorText, Field, Loading, Notice, Sheet } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  ACTIVITY_REFUSAL,
  ACTIVITY_TYPES,
  decodePolyline,
  distanceToM,
  encodePolyline,
  FIELD_PROBLEM,
  formatDistance,
  formatDuration,
  GPS_TYPES,
  paceLabel,
  thin,
  typeLabel,
} from '@/lib/activity';
import { addDays, localDate } from '@/lib/cycle';
import { formatDateTime } from '@/lib/format';
import { SOURCE_LABEL } from '@/lib/health';
import { parseNum, type Units } from '@/lib/monitoring';
import { backgroundCapable, startTracking, stopTracking } from '@/lib/recorder';
import {
  beginRecording,
  clearRecording,
  setTracking,
  stopRecording,
  useRecording,
  type Recording,
} from '@/lib/recording';
import { progressMade } from '@/lib/milestones';
import { supabase } from '@/lib/supabase';
import type { Activity, ActivityRoute, ActivitySettings, ActivityType } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

// unique (org_id, activity_id) makes the embed one-to-one: an object, or null when there is none or RLS hides it.
type Row = Activity & { activity_routes: Pick<ActivityRoute, 'polyline'> | null };

function refusal(r: { reason?: string; field?: string }) {
  return (r.field && FIELD_PROBLEM[r.field]) || ACTIVITY_REFUSAL[r.reason ?? ''] || 'Something went wrong.';
}

/**
 * A client's activities. The client records with GPS, logs by hand, deletes and chooses whether the team sees routes
 * (Train → Activity); the team reads totals, and routes only while shared (/client/[id]). RLS decides what each sees.
 */
export function ActivityView({ clientId, asClient }: { clientId: string; asClient: boolean }) {
  const [adding, setAdding] = useState(false);
  const { data, error, loading, reload } = useLoad(async () => {
    const [rows, settings, profile] = await Promise.all([
      supabase
        .from('activities')
        .select('*, activity_routes(polyline)')
        .eq('user_id', clientId)
        .order('started_at', { ascending: false })
        .limit(30),
      supabase.from('activity_settings').select('*').eq('user_id', clientId).maybeSingle(),
      supabase.from('client_profiles').select('units').eq('user_id', clientId).maybeSingle(),
    ]);
    return {
      rows: must(rows) as Row[],
      settings: must(settings) as ActivitySettings | null,
      units: ((must(profile) as { units: Units } | null)?.units ?? 'metric') as Units,
    };
  }, [clientId]);

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;
  const { rows, settings, units } = data;
  const sharing = settings?.share_routes ?? false;

  return (
    <>
      {asClient ? (
        <>
          <Sheet visible={adding} onClose={() => setAdding(false)} title="Log an activity">
            {adding ? (
              <ManualForm
                units={units}
                onDone={async (saved) => {
                  setAdding(false);
                  if (saved) await reload();
                }}
              />
            ) : null}
          </Sheet>
          <RecorderCard units={units} onSaved={reload} />
          <Button title="Log an activity by hand" icon="plus" variant="secondary" onPress={() => setAdding(true)} />
        </>
      ) : null}
      <WeekTotals rows={rows} units={units} />
      <HealthView clientId={clientId} asClient={asClient} onSynced={reload} />
      {asClient ? (
        <SharingCard sharing={sharing} onChanged={reload} />
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          {sharing ? 'Routes are shared with the team.' : 'Totals only: this client keeps their routes private.'}
        </ThemedText>
      )}
      {rows.length ? (
        rows.map((a) => <ActivityCard key={a.id} activity={a} units={units} asClient={asClient} onDeleted={reload} />)
      ) : (
        <Empty icon="footprints">{asClient ? 'No activities yet. Record a run or walk, or log one by hand.' : 'No activities yet.'}</Empty>
      )}
    </>
  );
}

function WeekTotals({ rows, units }: { rows: Row[]; units: Units }) {
  const since = addDays(localDate(new Date()), -6);
  const week = rows.filter((a) => localDate(new Date(a.started_at)) >= since);
  if (!week.length) return null;
  const m = week.reduce((s, a) => s + (a.distance_m ?? 0), 0);
  const secs = week.reduce((s, a) => s + a.duration_s, 0);
  return (
    <Card>
      <ThemedText type="smallBold">Last 7 days</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {[`${week.length} activit${week.length === 1 ? 'y' : 'ies'}`, m ? formatDistance(m, units) : null, formatDuration(secs)]
          .filter(Boolean)
          .join(' · ')}
      </ThemedText>
    </Card>
  );
}

// ───────────────────────── GPS recording ─────────────────────────

function RecorderCard({ units, onSaved }: { units: Units; onSaved: () => void }) {
  const rec = useRecording();
  const [type, setType] = useState<ActivityType>('run');
  const [background, setBackground] = useState<'yes' | 'no'>('yes');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setErr(null);
    // Starts straight from the tap so the browser / OS can prompt for location.
    const r = await startTracking(backgroundCapable && background === 'yes');
    setBusy(false);
    if (!r.ok) {
      setErr(
        r.reason === 'unsupported'
          ? 'This device can’t share its location.'
          : 'Location is blocked for Embody. Allow it in your browser or phone settings (Settings → Privacy → Location), then try again.',
      );
      return;
    }
    beginRecording(type, r.background, Date.now());
  }

  async function resume() {
    setBusy(true);
    setErr(null);
    const r = await startTracking(backgroundCapable && rec.background);
    setBusy(false);
    if (!r.ok) setErr('Location is blocked for Embody. Allow it in your settings, then resume.');
    else setTracking(true, r.background);
  }

  async function finish() {
    await stopTracking();
    stopRecording(Date.now());
  }

  async function save() {
    setBusy(true);
    setErr(null);
    const durationS = Math.max(1, Math.round(((rec.endedAt ?? rec.startedAt) - rec.startedAt) / 1000));
    const route = rec.points.length >= 2 ? encodePolyline(thin(rec.points)) : null;
    const { data, error } = await supabase.rpc('log_activity', {
      p_type: rec.type,
      p_source: 'gps',
      p_started_at: new Date(rec.startedAt).toISOString(),
      p_duration_s: durationS,
      p_distance_m: Math.round(rec.distanceM),
      p_note: null,
      p_route: route,
    });
    setBusy(false);
    const r = data as { ok: boolean; reason?: string; field?: string } | null;
    if (error || !r?.ok) {
      setErr(error ? `Couldn’t save (${error.message}). Your recording is kept; try again.` : refusal(r ?? {}));
      return;
    }
    clearRecording();
    progressMade();
    onSaved();
  }

  if (rec.status === 'idle') {
    return (
      <Card>
        <ThemedText type="smallBold">Record with GPS</ThemedText>
        <Chips options={GPS_TYPES} value={type} onChange={setType} />
        {backgroundCapable ? (
          <>
            <ThemedText type="small" themeColor="textSecondary">
              Keep recording with the screen off?
            </ThemedText>
            <Chips
              options={[
                { value: 'yes', label: 'Yes (allow “Always”)' },
                { value: 'no', label: 'Only while open' },
              ]}
              value={background}
              onChange={setBackground}
            />
          </>
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Keep this screen open while you record.
          </ThemedText>
        )}
        <ErrorText>{err}</ErrorText>
        <Button title="Start recording" icon="play" busy={busy} onPress={start} />
      </Card>
    );
  }

  return (
    <Card>
      <View style={styles.row}>
        <ThemedText type="smallBold" style={styles.flex}>
          {typeLabel(rec.type)}
        </ThemedText>
        <Badge
          label={rec.status === 'stopped' ? 'Finished' : rec.tracking ? (rec.background ? 'Recording' : 'Recording (app open)') : 'Paused'}
          tone={rec.status === 'stopped' ? 'success' : rec.tracking ? 'danger' : 'warning'}
        />
      </View>
      <LiveStats rec={rec} units={units} />
      <ErrorText>{err}</ErrorText>
      {rec.status === 'recording' ? (
        <>
          {!rec.tracking ? (
            <>
              <Notice tone="warning">GPS stopped when the app closed. Resume to keep recording, or finish now.</Notice>
              <Button title="Resume GPS" icon="locate" busy={busy} onPress={resume} />
            </>
          ) : null}
          <Button title="Finish" icon="square" variant="accent" onPress={finish} />
        </>
      ) : (
        <>
          {rec.points.length < 2 ? <Notice tone="warning">No route was recorded (no GPS fix). It saves with the time only.</Notice> : null}
          <Button title="Save activity" icon="check" busy={busy} onPress={save} />
          <Button title="Discard" icon="trash-2" variant="secondary" disabled={busy} onPress={clearRecording} />
        </>
      )}
    </Card>
  );
}

function LiveStats({ rec, units }: { rec: Recording; units: Units }) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (rec.status !== 'recording') return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [rec.status]);
  const end = rec.endedAt ?? (now || rec.startedAt);
  const secs = Math.max(0, Math.round((end - rec.startedAt) / 1000));
  return (
    <>
      <View style={styles.stats}>
        <Stat label="Distance" value={formatDistance(rec.distanceM, units)} />
        <Stat label="Time" value={formatDuration(secs)} />
        <Stat label={rec.type === 'ride' ? 'Speed' : 'Pace'} value={paceLabel(rec.type, rec.distanceM, secs, units) || '–'} />
      </View>
      {rec.points.length >= 2 ? <RouteSketch points={rec.points} /> : null}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.flex}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="subtitle">{value}</ThemedText>
    </View>
  );
}

/** The route's shape as dots (no map tiles: nothing leaves the app). */
function RouteSketch({ points }: { points: readonly { lat: number; lng: number }[] }) {
  const theme = useTheme();
  const dots = useMemo(() => {
    const p = thin(points, 150);
    const lats = p.map((q) => q.lat);
    const lngs = p.map((q) => q.lng);
    const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
    // Longitude degrees shrink with latitude; keep the shape's proportions.
    const k = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180));
    const span = Math.max(maxLat - minLat, (maxLng - minLng) * k, 1e-6);
    return p.map((q) => ({
      x: (((q.lng - minLng) * k) / span) * 100,
      y: ((maxLat - q.lat) / span) * 100,
    }));
  }, [points]);
  return (
    <View
      accessibilityLabel="Route shape"
      style={[styles.sketch, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <View style={styles.sketchInner}>
        {dots.map((d, i) => (
          <View
            key={i}
            style={[
              styles.dot,
              {
                left: `${d.x}%`,
                top: `${d.y}%`,
                backgroundColor: i === 0 ? theme.success : i === dots.length - 1 ? theme.danger : theme.primary,
              },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

// ───────────────────────── Manual log ─────────────────────────

const DAYS = [
  { value: 0, label: 'Today' },
  { value: 1, label: 'Yesterday' },
  { value: 2, label: '2 days ago' },
];

function ManualForm({ units, onDone }: { units: Units; onDone: (saved: boolean) => void }) {
  const [type, setType] = useState<ActivityType>('walk');
  const [day, setDay] = useState(0);
  const [time, setTime] = useState('');
  const [minutes, setMinutes] = useState('');
  const [distance, setDistance] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const withDistance = ACTIVITY_TYPES.find((t) => t.value === type)!.distance;
  const hm = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(time.trim());
  const mins = parseNum(minutes);
  const dist = withDistance ? parseNum(distance) : null;
  const valid =
    hm != null && mins != null && mins >= 1 && mins <= 1440 && (dist == null || (Number.isFinite(dist) && dist >= 0));

  async function save() {
    if (!hm || mins == null) return;
    // Local wall-clock time on the chosen local date.
    const start = new Date(`${addDays(localDate(new Date()), -day)}T${hm[1].padStart(2, '0')}:${hm[2]}:00`);
    setBusy(true);
    setErr(null);
    const { data, error } = await supabase.rpc('log_activity', {
      p_type: type,
      p_source: 'manual',
      p_started_at: start.toISOString(),
      p_duration_s: Math.round(mins * 60),
      p_distance_m: dist == null ? null : distanceToM(dist, units),
      p_note: note.trim() || null,
      p_route: null,
    });
    setBusy(false);
    const r = data as { ok: boolean; reason?: string; field?: string } | null;
    if (error || !r?.ok) {
      setErr(error?.message ?? refusal(r ?? {}));
      return;
    }
    progressMade();
    onDone(true);
  }

  return (
    <Card>
      <Chips options={ACTIVITY_TYPES} value={type} onChange={setType} />
      <Chips options={DAYS} value={day} onChange={setDay} />
      <Field label="Start time" placeholder="07:30" value={time} onChangeText={setTime} keyboardType="numbers-and-punctuation" />
      <Field label="Duration (minutes)" placeholder="45" value={minutes} onChangeText={setMinutes} keyboardType="decimal-pad" />
      {withDistance ? (
        <Field
          label={`Distance (${units === 'imperial' ? 'mi' : 'km'})`}
          placeholder="Optional"
          value={distance}
          onChangeText={setDistance}
          keyboardType="decimal-pad"
        />
      ) : null}
      <Field label="Note" placeholder="Optional" value={note} onChangeText={setNote} maxLength={300} />
      <ErrorText>{err}</ErrorText>
      <Button title="Save" icon="check" busy={busy} disabled={!valid} onPress={save} />
      <Button title="Cancel" variant="secondary" disabled={busy} onPress={() => onDone(false)} />
    </Card>
  );
}

// ───────────────────────── List and sharing ─────────────────────────

function ActivityCard({ activity: a, units, asClient, onDeleted }: { activity: Row; units: Units; asClient: boolean; onDeleted: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const route = a.activity_routes?.polyline;
  const points = useMemo(() => (route ? decodePolyline(route) : []), [route]);

  async function remove() {
    setBusy(true);
    const { data, error } = await supabase.rpc('delete_activity', { p_activity: a.id });
    setBusy(false);
    const r = data as { ok: boolean; reason?: string } | null;
    if (error || !r?.ok) setErr(error?.message ?? refusal(r ?? {}));
    else onDeleted();
  }

  return (
    <Card>
      <View style={styles.row}>
        <ThemedText type="smallBold" style={styles.flex}>
          {typeLabel(a.type)}
        </ThemedText>
        <Badge
          label={a.source === 'gps' ? 'GPS' : a.source === 'manual' ? 'Logged' : SOURCE_LABEL[a.source]}
          tone={a.source === 'manual' ? 'neutral' : 'info'}
        />
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {[
          formatDateTime(a.started_at),
          formatDuration(a.duration_s),
          a.distance_m != null ? formatDistance(a.distance_m, units) : null,
          paceLabel(a.type, a.distance_m, a.duration_s, units) || null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </ThemedText>
      {a.note ? <ThemedText type="small">{a.note}</ThemedText> : null}
      {points.length >= 2 ? <RouteSketch points={points} /> : null}
      <ErrorText>{err}</ErrorText>
      {asClient ? (
        confirm ? (
          <View style={styles.row}>
            <View style={styles.flex}>
              <Button title="Delete" icon="trash-2" variant="danger" busy={busy} onPress={remove} />
            </View>
            <View style={styles.flex}>
              <Button title="Keep" variant="secondary" disabled={busy} onPress={() => setConfirm(false)} />
            </View>
          </View>
        ) : (
          <Button title="Delete" icon="trash-2" variant="secondary" onPress={() => setConfirm(true)} />
        )
      ) : null}
    </Card>
  );
}

function SharingCard({ sharing, onChanged }: { sharing: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function change(v: 'yes' | 'no') {
    setBusy(true);
    setErr(null);
    const { data, error } = await supabase.rpc('set_activity_sharing', { p_share_routes: v === 'yes' });
    setBusy(false);
    const r = data as { ok: boolean; reason?: string } | null;
    if (error || !r?.ok) setErr(error?.message ?? refusal(r ?? {}));
    else onChanged();
  }
  return (
    <Card>
      <ThemedText type="smallBold">Share routes with your coach?</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Your coach always sees the type, time and distance. Routes show where you went.
      </ThemedText>
      <View style={{ opacity: busy ? 0.5 : 1 }}>
        <Chips
          options={[
            { value: 'no', label: 'Keep private' },
            { value: 'yes', label: 'Share routes' },
          ]}
          value={sharing ? 'yes' : 'no'}
          onChange={change}
        />
      </View>
      <ErrorText>{err}</ErrorText>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stats: { flexDirection: 'row', gap: Spacing.two },
  sketch: { height: 160, borderRadius: Radius.sm, borderWidth: 1, padding: Spacing.three },
  sketchInner: { flex: 1, aspectRatio: 1, alignSelf: 'center' },
  dot: { position: 'absolute', width: 5, height: 5, borderRadius: 3, marginLeft: -2, marginTop: -2 },
});
