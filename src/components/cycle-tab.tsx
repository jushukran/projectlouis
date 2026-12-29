import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  CycleCalendar,
  ESTIMATE_NOTE,
  GuidanceCards,
  LogDaySheet,
  PhaseTag,
  predictionLine,
} from '@/components/cycle-ui';
import { Muse } from '@/components/muse';
import { Paywall } from '@/components/paywall';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chips, ErrorText, Heading, Loading, Notice } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAccess } from '@/lib/access';
import { useAuth } from '@/lib/auth';
import { addDays, labelOf, localDate, PHASES, periodsOf, predict, REASONS, STATUSES } from '@/lib/cycle';
import { supabase } from '@/lib/supabase';
import type { CycleDay, CycleGuidance, CyclePhase, CycleReason, CycleSettings, CycleStatus } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

/** Days loaded for prediction and the calendar: about a year (6 cycles of history and then some). */
const HISTORY_DAYS = 400;

/**
 * A client's cycle: today's phase, a quick log, the month calendar and the business's guidance for the phase.
 * Settings (status, sharing) come first; a client without a cycle sees no predictions. RLS: own rows only.
 */
export function CycleTab() {
  const theme = useTheme();
  const { session } = useAuth();
  const uid = session?.user.id ?? '';
  const { locked } = useAccess();
  const [logDay, setLogDay] = useState<string | null>(null);
  const [phaseView, setPhaseView] = useState<CyclePhase | null>(null);
  const [editing, setEditing] = useState(false);
  const { data, error, loading, reload } = useLoad(async () => {
    const today = localDate(new Date());
    const [settings, days, guidance] = await Promise.all([
      supabase.from('cycle_settings').select('*').eq('user_id', uid).maybeSingle(),
      supabase.from('cycle_days').select('*').eq('user_id', uid).gte('day', addDays(today, -HISTORY_DAYS)).order('day'),
      supabase.from('cycle_guidance').select('*'),
    ]);
    return {
      today,
      settings: must(settings) as CycleSettings | null,
      days: must(days) as CycleDay[],
      guidance: must(guidance) as CycleGuidance[],
    };
  }, [uid]);

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;
  const { today, settings, days, guidance } = data;

  if (!settings?.status || editing) {
    return (
      <SettingsForm
        settings={settings}
        onDone={async () => {
          setEditing(false);
          await reload();
        }}
        onCancel={settings?.status ? () => setEditing(false) : undefined}
      />
    );
  }

  const shareLine = settings.share_with_team ? 'Shared with your coach' : 'Private: your coach can’t see your cycle';
  if (settings.status === 'not_applicable') {
    return (
      <>
        <Card>
          <ThemedText type="subtitle">Cycle tracking is off</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {settings.reason ? `${labelOf(REASONS, settings.reason)}. ` : ''}No phase predictions or reminders. Change this
            any time.
          </ThemedText>
        </Card>
        <Button title="Change my cycle settings" icon="settings" variant="secondary" onPress={() => setEditing(true)} />
      </>
    );
  }

  const periods = periodsOf(days);
  const p = predict(days, today);
  const shownPhase = phaseView ?? p.phase ?? 'follicular';
  const lockedGuidance = locked.filter((i) => i.kind === 'guidance' && i.phase === shownPhase);
  const existing = (day: string) => days.find((d) => d.day === day) ?? null;

  return (
    <>
      <View style={[styles.hero, { backgroundColor: theme.header }]}>
        {p.phase ? (
          <>
            <View style={styles.phase}>
              <Muse name={`phase-${p.phase}`} size={104} />
              <View style={styles.phaseText}>
                <PhaseTag prediction={p} onDark />
                <ThemedText type="small" style={{ color: theme.onHeader }}>
                  {predictionLine(p)}
                </ThemedText>
              </View>
            </View>
          </>
        ) : (
          <ThemedText type="smallBold" style={{ color: theme.onHeader }}>
            Log the first day of your period to see your phase.
          </ThemedText>
        )}
        <ThemedText type="small" style={{ color: theme.onHeader, opacity: 0.8 }}>
          {p.phase && p.basedOn === 0 ? 'Using a 28-day cycle until you log two periods. ' : ''}
          {ESTIMATE_NOTE}
        </ThemedText>
        <Button title={existing(today) ? 'Edit today' : 'Log today'} icon="plus" onPress={() => setLogDay(today)} />
      </View>
      {settings.status === 'irregular' ? (
        <Notice tone="info">Your cycle is irregular, so dates are rough guides. Logging every period helps.</Notice>
      ) : null}
      <ErrorText>{error}</ErrorText>

      <CycleCalendar today={today} days={days} periods={periods} prediction={p.phase ? p : null} onSelect={setLogDay} />

      <Heading>Guidance</Heading>
      <Chips options={PHASES} value={shownPhase} onChange={setPhaseView} />
      {lockedGuidance.length && !guidance.some((g) => g.phase === shownPhase) ? null : (
        <GuidanceCards phase={shownPhase} guidance={guidance} />
      )}
      {lockedGuidance.length ? <Paywall feature="guidance" items={lockedGuidance} /> : null}

      <Heading>Settings</Heading>
      <Card onPress={() => setEditing(true)}>
        <ThemedText type="smallBold">
          {labelOf(STATUSES, settings.status)} cycle · {shareLine}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Tap to change.
        </ThemedText>
      </Card>

      {logDay ? (
        <LogDaySheet
          key={logDay}
          day={logDay}
          today={today}
          existing={existing(logDay)}
          onClose={() => setLogDay(null)}
          onSaved={async () => {
            setLogDay(null);
            await reload();
          }}
        />
      ) : null}
    </>
  );
}

function SettingsForm({
  settings,
  onDone,
  onCancel,
}: {
  settings: CycleSettings | null;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const [status, setStatus] = useState<CycleStatus | null>(settings?.status ?? null);
  const [reason, setReason] = useState<CycleReason | null>(settings?.reason ?? null);
  const [share, setShare] = useState(settings?.share_with_team ?? true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function save() {
    if (!status) return setNote('Choose one of the options above.');
    setBusy(true);
    setNote(null);
    const { data, error } = await supabase.rpc('save_cycle_settings', {
      p_status: status,
      p_reason: status === 'not_applicable' ? reason : null,
      p_share: share,
    });
    setBusy(false);
    if (error) {
      console.error('[cycle] save_cycle_settings failed', error);
      return setNote(error.message);
    }
    if (!data.ok) return setNote(data.reason === 'not_client' ? 'Only clients track their cycle.' : 'Check your answers.');
    onDone();
  }

  return (
    <>
      <Card>
        <ThemedText type="subtitle">Your cycle</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Tracking your cycle lets your coach match food and training to each phase.
        </ThemedText>
      </Card>
      <ThemedText style={styles.label}>How is your cycle?</ThemedText>
      <Chips options={STATUSES} value={status} onChange={setStatus} />
      {status === 'not_applicable' ? (
        <>
          <ThemedText style={styles.label}>Why? (optional)</ThemedText>
          <Chips options={REASONS} value={reason} onChange={(v) => setReason(v === reason ? null : v)} />
        </>
      ) : null}
      <ThemedText style={styles.label}>Share my cycle with my coach</ThemedText>
      <Chips
        options={[
          { value: 'on', label: 'Shared' },
          { value: 'off', label: 'Private' },
        ]}
        value={share ? 'on' : 'off'}
        onChange={(v) => setShare(v === 'on')}
      />
      <ThemedText type="small" themeColor="textSecondary">
        {share
          ? 'Your coach sees your phase, period days and symptoms.'
          : 'Your coach sees nothing of your cycle, not even whether you track it.'}
      </ThemedText>
      <Notice tone="warning">{note}</Notice>
      <Button title="Save" icon="check" onPress={save} busy={busy} />
      {onCancel ? <Button title="Cancel" variant="secondary" onPress={onCancel} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.two },
  phase: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  phaseText: { flex: 1, gap: 4 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: 600 },
});
