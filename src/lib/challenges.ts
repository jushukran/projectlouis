import { addDays } from '@/lib/cycle';
import type { Challenge, ChallengeAudience, ChallengeMetric } from '@/lib/types';

// Option values mirror the CHECK lists in supabase/migrations/*_challenges.sql.

export const METRICS: readonly { value: ChallengeMetric; label: string; unit: readonly [string, string] }[] = [
  { value: 'workouts', label: 'Workouts completed', unit: ['workout', 'workouts'] },
  { value: 'check_ins', label: 'Check-ins submitted', unit: ['check-in', 'check-ins'] },
  { value: 'habit', label: 'Daily habit', unit: ['day', 'days'] },
  { value: 'distance', label: 'Distance (activities)', unit: ['km', 'km'] },
];

export function scoreLabel(metric: ChallengeMetric, n: number) {
  // distance scores are metres.
  if (metric === 'distance') return `${(n / 1000).toFixed(1)} km`;
  const unit = METRICS.find((m) => m.value === metric)!.unit;
  return `${n} ${unit[n === 1 ? 0 : 1]}`;
}

export const CHALLENGE_AUDIENCES: readonly { value: ChallengeAudience; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'all', label: 'All clients' },
  { value: 'selected', label: 'Selected clients' },
];

export const LENGTHS = [7, 14, 21, 30] as const;

export const CHALLENGE_REFUSAL: Record<string, string> = {
  not_client: 'Only clients take part in challenges.',
  not_found: 'This challenge isn’t open to you.',
  ended: 'This challenge has ended.',
  not_started: 'This challenge hasn’t started yet.',
  not_habit: 'This challenge counts automatically.',
};

export type ChallengeStatus = 'draft' | 'upcoming' | 'live' | 'ended';

/** Status from the business's today (org_today()); dates are local dates. */
export function challengeStatus(c: Pick<Challenge, 'audience' | 'starts_on' | 'ends_on'>, today: string): ChallengeStatus {
  if (c.audience === 'draft') return 'draft';
  if (c.ends_on < today) return 'ended';
  return c.starts_on > today ? 'upcoming' : 'live';
}

export const STATUS_LABEL: Record<ChallengeStatus, string> = {
  draft: 'Draft',
  upcoming: 'Upcoming',
  live: 'Live',
  ended: 'Ended',
};

/** Start choices relative to the business's today: today, tomorrow, next Monday. */
export function startChoices(today: string) {
  const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  return [
    { value: today, label: 'Today' },
    { value: addDays(today, 1), label: 'Tomorrow' },
    { value: addDays(today, 7 - dow), label: 'Next Monday' },
  ].filter((c, i, all) => all.findIndex((o) => o.value === c.value) === i);
}

export function endOf(start: string, days: number) {
  return addDays(start, days - 1);
}
