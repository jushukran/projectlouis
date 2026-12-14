import { StyleSheet, View } from 'react-native';

import { CycleCalendar, ESTIMATE_NOTE, logSummary, PhaseTag, predictionLine } from '@/components/cycle-ui';
import { ThemedText } from '@/components/themed-text';
import { Card, ErrorText, Heading, Loading } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { addDays, dayLabel, labelOf, localDate, periodsOf, predict, REASONS } from '@/lib/cycle';
import { supabase } from '@/lib/supabase';
import type { CycleDay, CycleSettings } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

/**
 * The team's view of one client's cycle. RLS returns nothing unless the client shares it, so "not shared" also
 * covers a client who never set it up.
 */
export function ClientCycle({ clientId }: { clientId: string }) {
  const { data, error, loading } = useLoad(async () => {
    const today = localDate(new Date());
    const [settings, days] = await Promise.all([
      supabase.from('cycle_settings').select('*').eq('user_id', clientId).maybeSingle(),
      supabase.from('cycle_days').select('*').eq('user_id', clientId).gte('day', addDays(today, -400)).order('day'),
    ]);
    return { today, settings: must(settings) as CycleSettings | null, days: must(days) as CycleDay[] };
  }, [clientId]);

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;
  const { today, settings, days } = data;

  let body;
  if (!settings) {
    body = (
      <ThemedText type="small" themeColor="textSecondary">
        Not shared. The client hasn&apos;t set up cycle tracking, or keeps it private.
      </ThemedText>
    );
  } else if (settings.status === 'not_applicable') {
    body = (
      <Card>
        <ThemedText type="small">
          No cycle to track{settings.reason ? `: ${labelOf(REASONS, settings.reason).toLowerCase()}` : ''}.
        </ThemedText>
      </Card>
    );
  } else {
    const p = predict(days, today);
    const recent = days.filter((d) => d.day >= addDays(today, -30)).reverse();
    body = (
      <>
        <Card>
          {p.phase ? <PhaseTag prediction={p} /> : <ThemedText type="smallBold">No period logged yet</ThemedText>}
          <ThemedText type="small" themeColor="textSecondary">
            {predictionLine(p)}
            {settings.status === 'irregular' ? ' · Irregular cycle' : ''}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {p.cycleLength}-day cycle, {p.periodLength}-day period
            {p.basedOn ? ` (from ${p.basedOn} logged cycle${p.basedOn === 1 ? '' : 's'})` : ' (default)'}. {ESTIMATE_NOTE}
          </ThemedText>
        </Card>
        <CycleCalendar today={today} days={days} periods={periodsOf(days)} prediction={p.phase ? p : null} />
        <Heading>Last 30 days</Heading>
        {recent.length ? (
          recent.map((d) => (
            <View key={d.id} style={styles.row}>
              <ThemedText type="smallBold" style={styles.date}>
                {dayLabel(d.day)}
              </ThemedText>
              <ThemedText type="small" style={styles.flex}>
                {logSummary(d)}
              </ThemedText>
            </View>
          ))
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Nothing logged in the last 30 days.
          </ThemedText>
        )}
      </>
    );
  }

  return (
    <>
      <Heading>Cycle</Heading>
      <ErrorText>{error}</ErrorText>
      {body}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: Spacing.two },
  date: { width: 110 },
});
