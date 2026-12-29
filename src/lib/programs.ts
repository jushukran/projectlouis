import type { Effort, Equipment, Measure, Muscle, RestSeconds, WorkoutEntry } from '@/lib/types';

// Option values mirror the CHECK lists in supabase/migrations/*_programs.sql.

type Opt<T> = readonly { value: T; label: string }[];

export const MUSCLES: Opt<Muscle> = [
  { value: 'chest', label: 'Chest' },
  { value: 'back', label: 'Back' },
  { value: 'shoulders', label: 'Shoulders' },
  { value: 'biceps', label: 'Biceps' },
  { value: 'triceps', label: 'Triceps' },
  { value: 'core', label: 'Core' },
  { value: 'glutes', label: 'Glutes' },
  { value: 'quads', label: 'Quads' },
  { value: 'hamstrings', label: 'Hamstrings' },
  { value: 'calves', label: 'Calves' },
  { value: 'full_body', label: 'Full body' },
  { value: 'cardio', label: 'Cardio' },
];

export const EQUIPMENT: Opt<Equipment> = [
  { value: 'none', label: 'Bodyweight' },
  { value: 'dumbbell', label: 'Dumbbell' },
  { value: 'barbell', label: 'Barbell' },
  { value: 'kettlebell', label: 'Kettlebell' },
  { value: 'machine', label: 'Machine' },
  { value: 'cable', label: 'Cable' },
  { value: 'band', label: 'Band' },
  { value: 'bench', label: 'Bench' },
  { value: 'pullup_bar', label: 'Pull-up bar' },
  { value: 'cardio_machine', label: 'Cardio machine' },
  { value: 'other', label: 'Other' },
];

/** What someone has to train with; an exercise fits when everything it needs is in `has` (null = a full gym). */
export const KITS = [
  { value: 'any', label: 'Full gym', has: null },
  { value: 'dumbbells', label: 'Dumbbells', has: ['none', 'dumbbell', 'bench'] },
  { value: 'bodyweight', label: 'Bodyweight', has: ['none'] },
] as const satisfies readonly { value: string; label: string; has: readonly Equipment[] | null }[];
export type Kit = (typeof KITS)[number]['value'];

export function fitsKit(equipment: readonly Equipment[], kit: Kit) {
  const has: readonly Equipment[] | null = KITS.find((k) => k.value === kit)?.has ?? null;
  // Untagged exercises can't be promised to someone without a gym.
  return !has || (equipment.length > 0 && equipment.every((e) => has.includes(e)));
}

export const MEASURES: Opt<Measure> = [
  { value: 'reps', label: 'Reps' },
  { value: 'time', label: 'Time' },
];

export const EFFORTS: Opt<Effort> = [
  { value: 'easy', label: 'Easy' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'hard', label: 'Hard' },
  { value: 'max', label: 'All out' },
];

export const REST: Opt<RestSeconds> = ([0, 30, 45, 60, 90, 120, 180, 240, 300] as const).map((s) => ({
  value: s,
  label: s === 0 ? 'None' : formatSeconds(s),
}));

export const SETS = [1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: String(n) }));
export const REPS = [3, 5, 6, 8, 10, 12, 15, 20].map((n) => ({ value: n, label: String(n) }));
export const SECONDS = [20, 30, 45, 60, 90, 120, 300, 600].map((n) => ({ value: n, label: formatSeconds(n) }));
export const WEEKS = [4, 6, 8, 12].map((n) => ({ value: n, label: `${n} wk` }));

export function formatSeconds(s: number) {
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return s % 60 ? `${m}:${String(s % 60).padStart(2, '0')}` : `${m} min`;
}

/** "3 × 8–12 · Hard · 20 kg · rest 90s" */
export function formatTarget(e: Pick<WorkoutEntry, 'sets' | 'reps' | 'reps_max' | 'seconds' | 'effort' | 'load_kg' | 'rest_seconds'>) {
  const target = e.seconds != null ? formatSeconds(e.seconds) : e.reps_max ? `${e.reps}–${e.reps_max}` : String(e.reps);
  return [
    `${e.sets} × ${target}`,
    e.effort ? EFFORTS.find((o) => o.value === e.effort)?.label : null,
    e.load_kg != null ? `${e.load_kg} kg` : null,
    e.rest_seconds ? `rest ${formatSeconds(e.rest_seconds)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export const PROGRAM_REFUSAL: Record<string, string> = {
  not_team: 'Only coaches can do that.',
  not_client: 'That person is not a client of this business.',
  not_found: 'Not found. It may have been removed.',
  archived: 'That program is archived. Restore it first.',
  not_assigned: 'This workout is not part of your current program.',
  finished: 'This workout is already finished.',
  nothing_logged: 'Tick at least one set before finishing.',
  invalid: 'That number is out of range.',
  not_owner: 'Only the owner can do that.',
  premium_required: 'Training programs are part of Premium. Ask your coach to unlock them.',
};
