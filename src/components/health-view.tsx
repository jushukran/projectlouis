import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chips, ErrorText, Notice } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useActiveOrg } from '@/lib/auth';
import { addDays, dayLabel, localDate } from '@/lib/cycle';
import { formatDateTime } from '@/lib/format';
import { healthAvailability, lastSync, syncHealth, type Availability } from '@/lib/health';
import { supabase } from '@/lib/supabase';
import type { HealthDay } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const NOT_HERE: Record<Exclude<Availability, { ok: true }>['why'], string> = {
  web: 'Connect Apple Health (Apple Watch) or Health Connect in the Embody app on your phone. It can’t be done on the web.',
  expo_go: 'Health sync needs the full Embody app build; it isn’t available in this preview app.',
  missing: 'Install or update Health Connect from the Play Store, then come back here.',
  unsupported: 'This device has no Health data (Apple Health isn’t available on it).',
};

function hm(min: number) {
  return `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, '0')}m`;
}

function avg(rows: readonly HealthDay[], k: 'steps' | 'resting_hr' | 'hrv_ms' | 'sleep_min') {
  const v = rows.map((r) => r[k]).filter((x): x is number => x != null);
  return v.length ? v.reduce((s, x) => s + Number(x), 0) / v.length : null;
}

/**
 * Daily steps, sleep, resting heart rate and HRV from Apple Health / Health Connect, plus the sync controls (client)
 * or a read-only summary (team). Imported workouts appear in the activity list. The team sees days only while the
 * client shares them (RLS: activity_settings.share_health, on when there is no row).
 */
export function HealthView({ clientId, asClient, onSynced }: { clientId: string; asClient: boolean; onSynced: () => void }) {
  const { data, error, reload } = useLoad(async () => {
    const since = addDays(localDate(new Date()), -13);
    const [days, settings] = await Promise.all([
      supabase.from('health_days').select('*').eq('user_id', clientId).gte('day', since).order('day', { ascending: false }),
      supabase.from('activity_settings').select('share_health').eq('user_id', clientId).maybeSingle(),
    ]);
    return {
      days: must(days) as HealthDay[],
      shared: (must(settings) as { share_health: boolean } | null)?.share_health ?? true,
    };
  }, [clientId]);

  if (!data) return error ? <ErrorText>{error}</ErrorText> : null;
  const week = data.days.filter((d) => d.day >= addDays(localDate(new Date()), -6));

  return (
    <>
      {asClient ? <SyncCard clientId={clientId} onSynced={() => (reload(), onSynced())} /> : null}
      {week.length ? (
        <Card>
          <ThemedText type="smallBold">Health, last 7 days</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {[
              avg(week, 'steps') != null ? `${Math.round(avg(week, 'steps')!).toLocaleString()} steps/day` : null,
              avg(week, 'sleep_min') != null ? `${hm(avg(week, 'sleep_min')!)} sleep` : null,
              avg(week, 'resting_hr') != null ? `resting HR ${Math.round(avg(week, 'resting_hr')!)}` : null,
              avg(week, 'hrv_ms') != null ? `HRV ${Math.round(avg(week, 'hrv_ms')!)} ms` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </ThemedText>
          {week.map((d) => (
            <View key={d.id} style={styles.row}>
              <ThemedText type="small" style={styles.day}>
                {dayLabel(d.day)}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
                {[
                  d.steps != null ? `${d.steps.toLocaleString()} steps` : null,
                  d.sleep_min != null ? hm(d.sleep_min) : null,
                  d.resting_hr != null ? `${d.resting_hr} bpm` : null,
                  d.hrv_ms != null ? `${Math.round(Number(d.hrv_ms))} ms` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </ThemedText>
            </View>
          ))}
        </Card>
      ) : !asClient ? (
        <ThemedText type="small" themeColor="textSecondary">
          {data.shared ? 'No health data synced this week.' : 'This client keeps their health numbers private.'}
        </ThemedText>
      ) : null}
      {asClient ? <HealthSharing shared={data.shared} hasData={data.days.length > 0} onChanged={reload} /> : null}
    </>
  );
}

function SyncCard({ clientId, onSynced }: { clientId: string; onSynced: () => void }) {
  const org = useActiveOrg();
  const [avail, setAvail] = useState<Availability | null>(null);
  const [last, setLast] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    healthAvailability()
      .then((a) => live && setAvail(a))
      .catch((e: unknown) => {
        console.warn('Health availability check failed', e);
        if (live) setAvail({ ok: false, why: 'unsupported' });
      });
    if (org) lastSync(org.id, clientId).then((d) => live && setLast(d));
    return () => {
      live = false;
    };
  }, [org, clientId]);

  if (!avail) return null;
  if (!avail.ok) return <Notice>{NOT_HERE[avail.why]}</Notice>;
  const r = avail.reader;

  async function sync() {
    if (!org) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      if (!last && !(await r.connect())) {
        setErr(`Allow Embody to read ${r.label} to sync.`);
        return;
      }
      const res = await syncHealth(r, org.id, clientId);
      setLast(new Date());
      setMsg(
        [
          `${res.workouts} new workout${res.workouts === 1 ? '' : 's'}`,
          `${res.days} day${res.days === 1 ? '' : 's'} updated`,
          res.alreadyLogged ? `${res.alreadyLogged} already logged here` : null,
        ]
          .filter(Boolean)
          .join(' · '),
      );
      onSynced();
    } catch (e) {
      console.warn('Health sync failed', e);
      setErr(e instanceof Error ? e.message : 'Sync failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <ThemedText type="smallBold">{r.label}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {last
          ? `Last synced ${formatDateTime(last.toISOString())}.`
          : `Bring in workouts, steps, sleep, resting heart rate and HRV from ${r.label}${r.source === 'apple_health' ? ' (and your Apple Watch)' : ''}.`}
      </ThemedText>
      {msg ? <ThemedText type="small">{msg}</ThemedText> : null}
      <ErrorText>{err}</ErrorText>
      <Button title={last ? 'Sync now' : `Connect ${r.label}`} icon="refresh-cw" busy={busy} onPress={sync} />
      {last ? (
        <Button title="Change permissions" variant="secondary" disabled={busy} onPress={() => r.connect().catch((e) => console.warn('Health permissions', e))} />
      ) : null}
    </Card>
  );
}

function HealthSharing({ shared, hasData, onChanged }: { shared: boolean; hasData: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function call(fn: 'set_health_sharing' | 'clear_health_days', args?: { p_share: boolean }) {
    setBusy(true);
    setErr(null);
    const { data, error } = fn === 'set_health_sharing' ? await supabase.rpc(fn, args!) : await supabase.rpc(fn);
    setBusy(false);
    setConfirm(false);
    const r = data as { ok: boolean; reason?: string } | null;
    if (error || !r?.ok) setErr(error?.message ?? (r?.reason === 'not_client' ? 'Only clients can do this.' : 'Something went wrong.'));
    else onChanged();
  }

  return (
    <Card>
      <ThemedText type="smallBold">Share health numbers with your coach?</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Daily steps, sleep, resting heart rate and HRV. Synced workouts always show like other activities.
      </ThemedText>
      <View style={{ opacity: busy ? 0.5 : 1 }}>
        <Chips
          options={[
            { value: 'yes', label: 'Share' },
            { value: 'no', label: 'Keep private' },
          ]}
          value={shared ? 'yes' : 'no'}
          onChange={(v) => call('set_health_sharing', { p_share: v === 'yes' })}
        />
      </View>
      {hasData ? (
        confirm ? (
          <View style={styles.row}>
            <View style={styles.flex}>
              <Button title="Remove" icon="trash-2" variant="danger" busy={busy} onPress={() => call('clear_health_days')} />
            </View>
            <View style={styles.flex}>
              <Button title="Keep" variant="secondary" disabled={busy} onPress={() => setConfirm(false)} />
            </View>
          </View>
        ) : (
          <Button title="Remove synced health days" icon="trash-2" variant="secondary" onPress={() => setConfirm(true)} />
        )
      ) : null}
      <ErrorText>{err}</ErrorText>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  day: { width: 96 },
});
