import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chips, Field, Icon, MultiChips, Notice, type IconName } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  addDays,
  dayLabel,
  FLOWS,
  labelOf,
  LH_TESTS,
  markOf,
  MUCUS,
  PHASES,
  SYMPTOMS,
  TOPICS,
  type Period,
  type Prediction,
} from '@/lib/cycle';
import { supabase } from '@/lib/supabase';
import type { CycleDay, CycleGuidance, CyclePhase, CycleTopic, Flow, LhTest, Mucus, Symptom } from '@/lib/types';

/** Phase colours from the brand tokens: fuchsia, forest green, ocean blue, leopard gold. Fills only, never text. */
export function usePhaseColors(): Record<CyclePhase, string> {
  const theme = useTheme();
  return { menstrual: theme.primary, follicular: theme.success, ovulatory: theme.info, luteal: theme.accent };
}

/** "Day 12 · Follicular" with the phase's colour dot. `onDark` for the forest header card. */
export function PhaseTag({ prediction, onDark }: { prediction: Prediction; onDark?: boolean }) {
  const colors = usePhaseColors();
  const theme = useTheme();
  if (!prediction.phase || prediction.cycleDay == null) return null;
  return (
    <View style={styles.tag}>
      <View style={[styles.dot, { backgroundColor: colors[prediction.phase] }]} />
      <ThemedText type="smallBold" style={onDark ? { color: theme.onHeader } : undefined}>
        Day {prediction.cycleDay} · {labelOf(PHASES, prediction.phase)}
        {prediction.lateBy > 0 ? ` · ${prediction.lateBy} day${prediction.lateBy === 1 ? '' : 's'} late` : ''}
      </ThemedText>
    </View>
  );
}

/** Next period and fertile window as one line, for summaries. */
export function predictionLine(p: Prediction) {
  if (!p.nextPeriod) return 'No period logged yet.';
  const short = { month: 'short', day: 'numeric' } as const;
  const next = p.lateBy > 0 ? 'Period expected any day' : `Next period around ${dayLabel(p.nextPeriod, short)}`;
  const fertile =
    p.fertileStart && p.lateBy === 0 ? ` · Fertile ${dayLabel(p.fertileStart, short)} – ${dayLabel(p.fertileEnd!, short)}` : '';
  return next + fertile;
}

export const ESTIMATE_NOTE = 'Predictions are estimates, not contraception.';

// ───────────────────────── Month calendar ─────────────────────────

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** A month grid (Monday first) with logged period, predicted period, fertile and ovulation marks. */
export function CycleCalendar({
  today,
  days,
  periods,
  prediction,
  onSelect,
}: {
  today: string;
  days: readonly CycleDay[];
  periods: readonly Period[];
  prediction: Prediction | null;
  /** Tap a day up to today (omit for read-only). */
  onSelect?: (day: string) => void;
}) {
  const theme = useTheme();
  const [month, setMonth] = useState(today.slice(0, 7));
  const first = `${month}-01`;
  const lead = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const logged = new Map(days.map((d) => [d.day, d]));
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length }, (_, i) => addDays(first, i)),
  ];
  while (cells.length % 7) cells.push(null);
  const shift = (n: number) => setMonth(addDays(n < 0 ? first : addDays(first, length - 1), n).slice(0, 7));

  return (
    <Card>
      <View style={styles.monthRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => shift(-1)} hitSlop={12}>
          <Icon name="chevron-left" />
        </Pressable>
        <ThemedText type="smallBold">{dayLabel(first, { month: 'long', year: 'numeric' })}</ThemedText>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => shift(1)} hitSlop={12}>
          <Icon name="chevron-right" />
        </Pressable>
      </View>
      <View style={styles.grid}>
        {WEEKDAYS.map((w, i) => (
          <View key={`h${i}`} style={styles.cell}>
            <ThemedText type="small" themeColor="textSecondary">
              {w}
            </ThemedText>
          </View>
        ))}
        {cells.map((day, i) => {
          if (!day) return <View key={`e${i}`} style={styles.cell} />;
          const mark = prediction ? markOf(day, today, periods, prediction) : periods.some((p) => day >= p.start && day <= p.end) ? 'period' : null;
          const log = logged.get(day);
          const isToday = day === today;
          const circle =
            mark === 'period'
              ? { backgroundColor: theme.primary, borderColor: theme.primary }
              : mark === 'predicted'
                ? { borderColor: theme.primary, borderStyle: 'dashed' as const }
                : mark === 'ovulation'
                  ? { backgroundColor: theme.infoSoft, borderColor: theme.info }
                  : mark === 'fertile'
                    ? { backgroundColor: theme.infoSoft, borderColor: theme.infoSoft }
                    : { borderColor: isToday ? theme.text : 'transparent' };
          const color = mark === 'period' ? theme.onPrimary : mark === 'fertile' || mark === 'ovulation' ? theme.info : theme.text;
          const selectable = !!onSelect && day <= today;
          return (
            <Pressable
              key={day}
              disabled={!selectable}
              accessibilityRole={selectable ? 'button' : undefined}
              accessibilityLabel={`${dayLabel(day)}${mark ? `, ${MARK_LABEL[mark]}` : ''}${log ? ', logged' : ''}`}
              onPress={() => onSelect?.(day)}
              style={styles.cell}>
              <View style={[styles.dayCircle, circle]}>
                <ThemedText type={isToday ? 'smallBold' : 'small'} style={{ color, opacity: day > today && !mark ? 0.5 : 1 }}>
                  {Number(day.slice(8))}
                </ThemedText>
              </View>
              <View style={[styles.logDot, { backgroundColor: log && (log.symptoms.length || log.mucus || log.lh_test || log.bbt_c != null) ? theme.accent : 'transparent' }]} />
            </Pressable>
          );
        })}
      </View>
      <View style={styles.legend}>
        <Legend swatch={{ backgroundColor: theme.primary }} label="Period" />
        <Legend swatch={{ borderColor: theme.primary, borderStyle: 'dashed', borderWidth: 1.5 }} label="Predicted" />
        <Legend swatch={{ backgroundColor: theme.infoSoft, borderColor: theme.info, borderWidth: 1.5 }} label="Fertile / ovulation" />
        <Legend swatch={{ backgroundColor: theme.accent, width: 6, height: 6 }} label="Symptoms" />
      </View>
    </Card>
  );
}

const MARK_LABEL = { period: 'period', predicted: 'predicted period', fertile: 'fertile window', ovulation: 'predicted ovulation' };

function Legend({ swatch, label }: { swatch: object; label: string }) {
  return (
    <View style={styles.tag}>
      <View style={[styles.swatch, swatch]} />
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </View>
  );
}

// ───────────────────────── Log one day ─────────────────────────

const REFUSAL: Record<string, string> = {
  not_client: 'Only clients can log their cycle.',
  invalid: 'Check that entry.',
};

/** The day's chips (flow, symptoms, optional ovulation signs) in a bottom sheet; saves with log_cycle_day. */
export function LogDaySheet({
  day,
  today,
  existing,
  onClose,
  onSaved,
}: {
  day: string;
  today: string;
  existing: CycleDay | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const theme = useTheme();
  const [flow, setFlow] = useState<Flow | null>(existing?.flow ?? null);
  const [symptoms, setSymptoms] = useState<Symptom[]>(existing?.symptoms ?? []);
  const [mucus, setMucus] = useState<Mucus | null>(existing?.mucus ?? null);
  const [lh, setLh] = useState<LhTest | null>(existing?.lh_test ?? null);
  const [bbt, setBbt] = useState(existing?.bbt_c != null ? String(existing.bbt_c) : '');
  const [signs, setSigns] = useState(!!(existing?.mucus || existing?.lh_test || existing?.bbt_c != null));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function save(clear = false) {
    const temp = bbt.trim() ? Number(bbt.replace(',', '.')) : null;
    if (!clear && temp != null && !(temp >= 34 && temp <= 42)) return setNote('Temperature should be in °C, e.g. 36.45.');
    setBusy(true);
    setNote(null);
    const { data, error } = await supabase.rpc('log_cycle_day', {
      p_day: day,
      p_flow: clear ? null : flow,
      p_symptoms: clear ? [] : symptoms,
      p_mucus: clear ? null : mucus,
      p_lh_test: clear ? null : lh,
      p_bbt_c: clear ? null : temp,
    });
    setBusy(false);
    if (error) {
      console.error('[cycle] log_cycle_day failed', error);
      return setNote(error.message);
    }
    if (!data.ok) return setNote(`${REFUSAL[data.reason] ?? data.reason}${data.field ? ` (${data.field})` : ''}`);
    onSaved();
  }

  const toggle = <T,>(set: (v: T | null) => void, current: T | null) => (v: T) => set(v === current ? null : v);

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={[styles.overlay, { backgroundColor: 'rgba(0,0,0,0.4)' }]} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: theme.background }]}>
        <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
          <View style={styles.monthRow}>
            <ThemedText type="subtitle">{day === today ? 'Today' : dayLabel(day, { weekday: 'long', month: 'short', day: 'numeric' })}</ThemedText>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12}>
              <Icon name="x" />
            </Pressable>
          </View>
          <ThemedText style={styles.label}>Period</ThemedText>
          <Chips options={FLOWS} value={flow} onChange={toggle(setFlow, flow)} />
          <ThemedText style={styles.label}>How you feel</ThemedText>
          <MultiChips options={SYMPTOMS} value={symptoms} onChange={setSymptoms} />
          {signs ? (
            <>
              <ThemedText style={styles.label}>Cervical mucus</ThemedText>
              <Chips options={MUCUS} value={mucus} onChange={toggle(setMucus, mucus)} />
              <ThemedText style={styles.label}>LH test</ThemedText>
              <Chips options={LH_TESTS} value={lh} onChange={toggle(setLh, lh)} />
              <Field
                label="Basal body temperature (°C)"
                value={bbt}
                onChangeText={setBbt}
                keyboardType="decimal-pad"
                placeholder="36.45"
                maxLength={5}
              />
            </>
          ) : (
            <Button title="Add ovulation signs" icon="thermometer" variant="secondary" onPress={() => setSigns(true)} />
          )}
          <Notice tone="warning">{note}</Notice>
          <Button title="Save" icon="check" onPress={() => save()} busy={busy} />
          {existing ? <Button title="Clear this day" variant="secondary" onPress={() => save(true)} disabled={busy} /> : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

// ───────────────────────── Guidance ─────────────────────────

export const TOPIC_ICON: Record<CycleTopic, IconName> = { nutrition: 'utensils', training: 'dumbbell', self_care: 'heart' };

/** The business's blocks for one phase, nutrition → training → self-care. */
export function GuidanceCards({ phase, guidance }: { phase: CyclePhase; guidance: readonly CycleGuidance[] }) {
  const theme = useTheme();
  const colors = usePhaseColors();
  const blocks = TOPICS.map((t) => guidance.find((g) => g.phase === phase && g.topic === t.value)).filter(
    (g): g is CycleGuidance => !!g,
  );
  if (!blocks.length) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Your coach hasn&apos;t added guidance for this phase yet.
      </ThemedText>
    );
  }
  return blocks.map((g) => (
    <Card key={g.id} style={{ borderLeftWidth: 4, borderLeftColor: colors[phase] }}>
      <View style={styles.tag}>
        <Icon name={TOPIC_ICON[g.topic]} size={16} color={theme.textSecondary} />
        <ThemedText type="small" themeColor="textSecondary">
          {labelOf(TOPICS, g.topic)}
        </ThemedText>
      </View>
      <ThemedText type="smallBold">{g.title}</ThemedText>
      <ThemedText type="small">{g.body}</ThemedText>
    </Card>
  ));
}

/** One logged day as text: flow, symptoms, signs. */
export function logSummary(d: CycleDay) {
  return [
    d.flow ? `${labelOf(FLOWS, d.flow)} flow` : null,
    ...d.symptoms.map((s) => labelOf(SYMPTOMS, s)),
    d.mucus ? `Mucus: ${labelOf(MUCUS, d.mucus).toLowerCase()}` : null,
    d.lh_test ? `LH ${labelOf(LH_TESTS, d.lh_test).toLowerCase()}` : null,
    d.bbt_c != null ? `${Number(d.bbt_c).toFixed(2)} °C` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

const styles = StyleSheet.create({
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 2, gap: 2 },
  dayCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logDot: { width: 5, height: 5, borderRadius: 3 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three, marginTop: Spacing.one },
  swatch: { width: 12, height: 12, borderRadius: 6 },
  overlay: { flex: 1 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '90%',
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
    width: '100%',
    maxWidth: 800,
    alignSelf: 'center',
  },
  sheetBody: { padding: Spacing.three, gap: 12, paddingBottom: Spacing.five },
  label: { fontSize: 14, lineHeight: 20, fontWeight: 600 },
});
