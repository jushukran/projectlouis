import type {
  CycleDay,
  CyclePhase,
  CycleReason,
  CycleStatus,
  CycleTopic,
  Flow,
  LhTest,
  Mucus,
  Symptom,
} from './types';

// Option values mirror the CHECK lists in supabase/migrations/*_cycle.sql.
// Pure functions only (no imports at runtime): scripts/check-cycle.mjs runs this file under plain Node.

type Opt<T> = readonly { value: T; label: string }[];

export const FLOWS: Opt<Flow> = [
  { value: 'spotting', label: 'Spotting' },
  { value: 'light', label: 'Light' },
  { value: 'medium', label: 'Medium' },
  { value: 'heavy', label: 'Heavy' },
];

export const SYMPTOMS: Opt<Symptom> = [
  { value: 'cramps', label: 'Cramps' },
  { value: 'bloating', label: 'Bloating' },
  { value: 'headache', label: 'Headache' },
  { value: 'breast_tenderness', label: 'Breast tenderness' },
  { value: 'acne', label: 'Acne' },
  { value: 'cravings', label: 'Cravings' },
  { value: 'low_energy', label: 'Low energy' },
  { value: 'high_energy', label: 'High energy' },
  { value: 'mood_low', label: 'Low mood' },
  { value: 'irritable', label: 'Irritable' },
  { value: 'mood_great', label: 'Great mood' },
  { value: 'poor_sleep', label: 'Poor sleep' },
  { value: 'high_libido', label: 'High libido' },
];

export const MUCUS: Opt<Mucus> = [
  { value: 'dry', label: 'Dry' },
  { value: 'sticky', label: 'Sticky' },
  { value: 'creamy', label: 'Creamy' },
  { value: 'watery', label: 'Watery' },
  { value: 'egg_white', label: 'Egg white' },
];

export const LH_TESTS: Opt<LhTest> = [
  { value: 'negative', label: 'Negative' },
  { value: 'positive', label: 'Positive' },
];

export const STATUSES: Opt<CycleStatus> = [
  { value: 'regular', label: 'Regular' },
  { value: 'irregular', label: 'Irregular' },
  { value: 'not_applicable', label: 'No cycle right now' },
];

export const REASONS: Opt<CycleReason> = [
  { value: 'pregnant', label: 'Pregnant' },
  { value: 'menopause', label: 'Menopause' },
  { value: 'hormonal_contraception', label: 'Hormonal contraception' },
  { value: 'other', label: 'Other' },
];

export const PHASES: Opt<CyclePhase> = [
  { value: 'menstrual', label: 'Menstrual' },
  { value: 'follicular', label: 'Follicular' },
  { value: 'ovulatory', label: 'Ovulatory' },
  { value: 'luteal', label: 'Luteal' },
];

export const TOPICS: Opt<CycleTopic> = [
  { value: 'nutrition', label: 'Nutrition' },
  { value: 'training', label: 'Training' },
  { value: 'self_care', label: 'Self-care' },
];

export function labelOf<T>(opts: Opt<T>, value: T | null | undefined) {
  return opts.find((o) => o.value === value)?.label ?? '';
}

// ───────────── Dates: 'YYYY-MM-DD' local dates, arithmetic in UTC days (no DST drift) ─────────────

const DAY_MS = 86_400_000;

/** The device's local date as 'YYYY-MM-DD' (what the client logs against). */
export function localDate(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toDays(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

function fromDays(n: number) {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

/** A 'YYYY-MM-DD' date as a label in the device's locale ("Mon, Dec 14"), never shifted by the time zone. */
export function dayLabel(
  iso: string,
  opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' },
) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
}

export function addDays(iso: string, n: number) {
  return fromDays(toDays(iso) + n);
}

export function daysBetween(from: string, to: string) {
  return toDays(to) - toDays(from);
}

// ───────────── Prediction ─────────────

export const DEFAULT_CYCLE = 28;
export const DEFAULT_PERIOD = 5;
const CYCLE_MIN = 21;
const CYCLE_MAX = 45;
/** Gaps between starts outside this range are missed logs or one-offs, not a cycle length. */
const GAP_MIN = 15;
const GAP_MAX = 60;
/** Bleeding days at most this far apart belong to one period (one unlogged day allowed). */
const SAME_PERIOD_GAP = 2;
const HISTORY = 6;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export type Period = { start: string; end: string };

/** Periods from the logged days: runs of light/medium/heavy flow (spotting alone doesn't start one). */
export function periodsOf(days: readonly Pick<CycleDay, 'day' | 'flow'>[]): Period[] {
  const bleeding = days
    .filter((d) => d.flow && d.flow !== 'spotting')
    .map((d) => d.day)
    .sort();
  const periods: Period[] = [];
  for (const day of bleeding) {
    const last = periods[periods.length - 1];
    if (last && daysBetween(last.end, day) <= SAME_PERIOD_GAP) last.end = day;
    else periods.push({ start: day, end: day });
  }
  return periods;
}

export type Prediction = {
  /** Average cycle length in days (default 28, clamped 21–45), and how many logged cycles it rests on. */
  cycleLength: number;
  periodLength: number;
  basedOn: number;
  lastStart: string | null;
  /** Day 1 = the first day of the last period; null with no period logged. */
  cycleDay: number | null;
  phase: CyclePhase | null;
  /** Days past the expected start (0 when not late). */
  lateBy: number;
  nextPeriod: string | null;
  ovulation: string | null;
  fertileStart: string | null;
  fertileEnd: string | null;
};

/** Cycle day of ovulation: 14 days before the next period (day 14 of a 28-day cycle). */
export function ovulationDay(cycleLength: number) {
  return cycleLength - 14;
}

/** Phase of cycle day `n` (1-based) for a cycle of `cycleLength` days with `periodLength` bleeding days. */
export function phaseOf(n: number, cycleLength: number, periodLength: number): CyclePhase {
  const ovulation = ovulationDay(cycleLength);
  if (n <= periodLength) return 'menstrual';
  if (n >= ovulation - 1 && n <= ovulation + 1) return 'ovulatory';
  return n < ovulation ? 'follicular' : 'luteal';
}

/**
 * Today's cycle day and phase, the next period and the fertile window, from logged period days.
 * Estimates only: ovulation is taken as 14 days before the next expected period; the fertile window is the five
 * days before it, the day itself and the day after.
 */
export function predict(days: readonly Pick<CycleDay, 'day' | 'flow'>[], today: string): Prediction {
  const periods = periodsOf(days.filter((d) => d.day <= today));
  const gaps = periods
    .slice(1)
    .map((p, i) => daysBetween(periods[i].start, p.start))
    .filter((g) => g >= GAP_MIN && g <= GAP_MAX)
    .slice(-HISTORY);
  const cycleLength = gaps.length
    ? clamp(Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length), CYCLE_MIN, CYCLE_MAX)
    : DEFAULT_CYCLE;
  // The latest period may still be running, so only finished ones count towards its length.
  const finished = periods.filter((p) => p.end < addDays(today, -SAME_PERIOD_GAP)).slice(-HISTORY);
  const periodLength = finished.length
    ? clamp(Math.round(finished.reduce((a, p) => a + daysBetween(p.start, p.end) + 1, 0) / finished.length), 2, 10)
    : DEFAULT_PERIOD;

  const last = periods[periods.length - 1];
  if (!last) {
    return {
      cycleLength,
      periodLength,
      basedOn: gaps.length,
      lastStart: null,
      cycleDay: null,
      phase: null,
      lateBy: 0,
      nextPeriod: null,
      ovulation: null,
      fertileStart: null,
      fertileEnd: null,
    };
  }
  const cycleDay = daysBetween(last.start, today) + 1;
  const expected = addDays(last.start, cycleLength);
  const lateBy = Math.max(0, daysBetween(expected, today));
  // Past the expected start: the next period is "any day now" (today); show the window of the cycle in progress.
  const nextPeriod = lateBy > 0 ? today : expected;
  const ovulation = addDays(last.start, ovulationDay(cycleLength) - 1);
  // Bleeding logged today or yesterday is the menstrual phase, however long the period runs.
  const bleedingNow = daysBetween(last.end, today) <= 1;
  const phase: CyclePhase =
    bleedingNow && cycleDay <= 10 ? 'menstrual' : lateBy > 0 ? 'luteal' : phaseOf(cycleDay, cycleLength, periodLength);
  return {
    cycleLength,
    periodLength,
    basedOn: gaps.length,
    lastStart: last.start,
    cycleDay,
    phase,
    lateBy,
    nextPeriod,
    ovulation,
    fertileStart: addDays(ovulation, -5),
    fertileEnd: addDays(ovulation, 1),
  };
}

export type DayMark = 'period' | 'predicted' | 'fertile' | 'ovulation' | null;

/**
 * What the calendar shows on `day`: a logged period beats a prediction. The cycle in progress shows its fertile
 * window; after the next expected start, predictions repeat for three cycles. Predicted periods are future only.
 */
export function markOf(day: string, today: string, periods: readonly Period[], p: Prediction): DayMark {
  if (periods.some((x) => day >= x.start && day <= x.end)) return 'period';
  if (!p.lastStart || !p.nextPeriod || day < p.lastStart) return null;
  const ov = ovulationDay(p.cycleLength);
  const since = daysBetween(p.nextPeriod, day);
  let n = daysBetween(p.lastStart, day) + 1;
  if (since >= 0) {
    if (since >= 3 * p.cycleLength) return null;
    n = (since % p.cycleLength) + 1;
    if (n <= p.periodLength) return day > today ? 'predicted' : null;
  }
  if (n === ov) return 'ovulation';
  return n >= ov - 5 && n <= ov + 1 ? 'fertile' : null;
}
