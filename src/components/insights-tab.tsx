import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Card, Empty, ErrorText, Heading, Loading, Segmented } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { dayLabel } from '@/lib/cycle';
import { supabase } from '@/lib/supabase';
import type { Insights, InsightsDays, InsightsWeek } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const RANGES = [
  { value: '7', label: '7d' },
  { value: '30', label: '30d' },
  { value: '90', label: '90d' },
] as const;
const SHORT: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };

/** Share as a whole percent, or a dash when there is nothing to divide by. */
function pct(n: number, of: number) {
  return of > 0 ? `${Math.round((n / of) * 100)}%` : '–';
}

/**
 * Team analytics from one RPC (team_insights): the owner sees the whole business plus a per-coach breakdown,
 * a coach only their assigned clients. Bars are plain Views; no chart library.
 */
export function InsightsTab() {
  const { role } = useAuth();
  const [range, setRange] = useState<'7' | '30' | '90'>('30');
  const days = Number(range) as InsightsDays;
  const { data, error, loading } = useLoad(async () => {
    const res = must(await supabase.rpc('team_insights', { p_days: days })) as Insights | { ok: false; reason: string };
    if (!res.ok) throw new Error(`Couldn't load insights (${res.reason}).`);
    return res;
  }, [days]);

  return (
    <>
      <Segmented options={RANGES} value={range} onChange={setRange} />
      <ErrorText>{error}</ErrorText>
      {loading && !data ? <Loading /> : data ? <Body data={data} owner={role === 'owner'} /> : null}
    </>
  );
}

function Body({ data, owner }: { data: Insights; owner: boolean }) {
  const t = data.totals;
  if (!t.clients) {
    return (
      <Empty icon="chart-column">
        {owner ? 'No clients yet. Insights fill in as clients train and check in.' : 'No clients assigned to you yet.'}
      </Empty>
    );
  }
  const atRisk = data.clients.filter((c) => c.at_risk);
  const cls = data.classes;
  return (
    <>
      <View style={styles.grid}>
        <Stat label="Active clients" value={String(t.active)} detail={`of ${t.clients}, last ${data.days} days`} />
        <Stat label="New this month" value={String(t.new_this_month)} />
        <Stat label="Onboarded" value={pct(t.onboarded, t.clients)} detail={`${t.onboarded} of ${t.clients}`} />
        <Stat
          label="Workout adherence"
          value={pct(t.workouts_done, t.workouts_planned)}
          detail={`${t.workouts_done} of ${t.workouts_planned} planned`}
        />
        <Stat label="Check-in streaks" value={String(t.with_streak)} detail="clients on a streak" />
        <Stat
          label="At risk"
          value={String(t.at_risk)}
          detail="nothing for 7+ days"
          tone={t.at_risk ? 'danger' : undefined}
        />
        <Stat
          label="Class fill"
          value={pct(cls.booked, cls.capacity)}
          detail={
            cls.classes ? `${cls.booked} of ${cls.capacity} spots, ${cls.classes} classes` : 'no classes in range'
          }
        />
        <Stat
          label="In a challenge"
          value={pct(t.in_challenge, t.clients)}
          detail={`${t.in_challenge} of ${t.clients}, ${t.challenges} running`}
        />
      </View>

      <Heading>Free vs premium</Heading>
      <Card>
        <Split a={t.premium} b={t.clients - t.premium} aLabel="Premium" bLabel="Free" />
        {!data.paywall ? (
          <ThemedText type="small" themeColor="textSecondary">
            The paywall is off, so every client has full access.
          </ThemedText>
        ) : null}
      </Card>

      <Heading>Weekly adherence</Heading>
      <Card>
        <WeekBars weeks={data.weeks} />
      </Card>

      <Heading>At risk</Heading>
      {atRisk.length ? (
        atRisk.map((c) => (
          <Card
            key={c.user_id}
            onPress={() =>
              router.push({
                pathname: '/client/[id]',
                params: { id: c.user_id },
              })
            }>
            <View style={styles.row}>
              <ThemedText type="smallBold" style={styles.flex} numberOfLines={1}>
                {c.name}
              </ThemedText>
              <Badge
                label={
                  c.last_active
                    ? `Last seen ${new Date(c.last_active).toLocaleDateString(undefined, SHORT)}`
                    : 'Never active'
                }
                tone="danger"
              />
            </View>
          </Card>
        ))
      ) : (
        <Empty icon="party-popper">Everyone has been active this week.</Empty>
      )}

      {owner && data.coaches ? (
        <>
          <Heading>By coach</Heading>
          {data.coaches.map((c) => (
            <Card key={c.coach_id ?? 'none'}>
              <View style={styles.row}>
                <ThemedText type="smallBold" style={styles.flex} numberOfLines={1}>
                  {c.name}
                </ThemedText>
                {c.role === 'owner' ? <Badge label="You" tone="info" /> : null}
                {c.at_risk ? <Badge label={`${c.at_risk} at risk`} tone="danger" /> : null}
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {c.clients === 1 ? '1 client' : `${c.clients} clients`} · {c.active} active · adherence{' '}
                {pct(c.done, c.planned)}
              </ThemedText>
              <Meter value={c.planned ? c.done / c.planned : 0} />
            </Card>
          ))}
        </>
      ) : null}

      <Heading>Clients</Heading>
      {data.clients.map((c) => (
        <Card key={c.user_id} onPress={() => router.push({ pathname: '/client/[id]', params: { id: c.user_id } })}>
          <View style={styles.row}>
            <ThemedText type="smallBold" style={styles.flex} numberOfLines={1}>
              {c.name}
            </ThemedText>
            {c.streak ? <Badge label={`${c.streak}-week streak`} tone="success" /> : null}
            {c.premium ? <Badge label="Premium" tone="info" /> : null}
          </View>
          <View style={styles.row}>
            <Spark weeks={c.weeks} />
            <ThemedText type="small" themeColor="textSecondary">
              {c.planned ? `${c.done}/${c.planned} workouts (${pct(c.done, c.planned)})` : 'No program'}
            </ThemedText>
          </View>
        </Card>
      ))}
    </>
  );
}

function Stat({ label, value, detail, tone }: { label: string; value: string; detail?: string; tone?: 'danger' }) {
  const theme = useTheme();
  return (
    <Card style={styles.stat}>
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
        {label}
      </ThemedText>
      <ThemedText type="subtitle" style={tone ? { color: theme.danger } : undefined}>
        {value}
      </ThemedText>
      {detail ? (
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
          {detail}
        </ThemedText>
      ) : null}
    </Card>
  );
}

/** A horizontal 0–1 bar. */
function Meter({ value }: { value: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.track, { backgroundColor: theme.glassTrack }]}>
      <View
        style={[
          styles.fill,
          {
            width: `${Math.round(Math.min(1, value) * 100)}%`,
            backgroundColor: theme.primary,
          },
        ]}
      />
    </View>
  );
}

/** Two shares of one bar, labelled with counts. */
function Split({ a, b, aLabel, bLabel }: { a: number; b: number; aLabel: string; bLabel: string }) {
  const theme = useTheme();
  const total = a + b;
  return (
    <>
      <View style={[styles.track, styles.splitTrack, { backgroundColor: theme.glassTrack }]}>
        {a ? <View style={{ flex: a, backgroundColor: theme.primary }} /> : null}
        {b ? <View style={{ flex: b, backgroundColor: theme.accent }} /> : null}
      </View>
      <View style={styles.row}>
        <ThemedText type="small" style={styles.flex}>
          {aLabel}: {a} ({pct(a, total)})
        </ThemedText>
        <ThemedText type="small">
          {bLabel}: {b} ({pct(b, total)})
        </ThemedText>
      </View>
    </>
  );
}

/** Completed (capped at planned) over planned, per week; a week with nothing planned shows an empty slot. */
function WeekBars({ weeks }: { weeks: InsightsWeek[] }) {
  const theme = useTheme();
  if (!weeks.some((w) => w.assigned)) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        No programs assigned in this range.
      </ThemedText>
    );
  }
  // More than 6 weeks (90d): no per-bar labels, which don't fit on a phone; first and last week underneath.
  const dense = weeks.length > 6;
  return (
    <>
      <View style={styles.bars} accessibilityLabel="Weekly workout adherence">
        {weeks.map((w) => {
          const share = w.assigned ? Math.min(1, w.completed / w.assigned) : 0;
          return (
            <View key={w.week_start} style={styles.barCol}>
              {dense ? null : (
                <ThemedText type="small" themeColor="textSecondary">
                  {pct(w.completed, w.assigned)}
                </ThemedText>
              )}
              <View style={[styles.barTrack, { backgroundColor: theme.glassTrack }]}>
                <View
                  style={[
                    styles.barFill,
                    {
                      height: `${Math.round(share * 100)}%`,
                      backgroundColor: theme.primary,
                    },
                  ]}
                />
              </View>
              {dense ? null : (
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {dayLabel(w.week_start, SHORT)}
                </ThemedText>
              )}
            </View>
          );
        })}
      </View>
      {dense ? (
        <View style={styles.row}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
            Week of {dayLabel(weeks[0].week_start, SHORT)}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {dayLabel(weeks[weeks.length - 1].week_start, SHORT)}
          </ThemedText>
        </View>
      ) : null}
    </>
  );
}

/** Tiny weekly adherence sparkline (bars), one per week of the range. */
function Spark({ weeks }: { weeks: InsightsWeek[] }) {
  const theme = useTheme();
  return (
    <View style={styles.spark}>
      {weeks.map((w) => (
        <View
          key={w.week_start}
          style={[
            styles.sparkBar,
            {
              height: w.assigned ? 3 + Math.round(Math.min(1, w.completed / w.assigned) * 17) : 3,
              backgroundColor: w.assigned ? theme.primary : theme.glassTrack,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  stat: { flexBasis: '47%', flexGrow: 1, gap: 2 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  splitTrack: { flexDirection: 'row', height: 14, borderRadius: 7 },
  fill: { height: '100%', borderRadius: 4 },
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.one,
    height: 150,
  },
  barCol: { flex: 1, alignItems: 'center', gap: 2, height: '100%' },
  barTrack: {
    flex: 1,
    width: '70%',
    maxWidth: 28,
    borderRadius: 6,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  barFill: { width: '100%', borderRadius: 6 },
  spark: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    height: 20,
    width: 90,
  },
  sparkBar: { flex: 1, maxWidth: 8, borderRadius: 2 },
});
