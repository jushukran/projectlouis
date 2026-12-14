import type {
  ActivityLevel,
  ClientAnswers,
  ClientProfile,
  DayTime,
  Experience,
  Goal,
  InjuryArea,
  ParqKey,
  Sex,
  TrainingLocation,
  Weekday,
} from '@/lib/types';

// Option values mirror the CHECK lists in supabase/migrations/*_client_profiles.sql.

type Opt<T> = readonly { value: T; label: string }[];

export const GOALS: Opt<Goal> = [
  { value: 'lose_fat', label: 'Lose fat' },
  { value: 'build_muscle', label: 'Build muscle' },
  { value: 'get_stronger', label: 'Get stronger' },
  { value: 'endurance', label: 'Endurance' },
  { value: 'mobility', label: 'Mobility' },
  { value: 'general_health', label: 'General health' },
  { value: 'sport', label: 'Sport performance' },
  { value: 'rehab', label: 'Recover from injury' },
  { value: 'confidence', label: 'Confidence' },
];

export const EXPERIENCE: Opt<Experience> = [
  { value: 'new', label: 'New to training' },
  { value: 'beginner', label: 'Under 1 year' },
  { value: 'intermediate', label: '1–3 years' },
  { value: 'advanced', label: '3+ years' },
];

export const ACTIVITY: Opt<ActivityLevel> = [
  { value: 'sedentary', label: 'Mostly sitting' },
  { value: 'light', label: 'Lightly active' },
  { value: 'moderate', label: 'Active' },
  { value: 'very_active', label: 'Very active' },
];

export const SEX: Opt<Sex> = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'other', label: 'Other' },
  { value: 'unsaid', label: 'Prefer not to say' },
];

export const INJURIES: Opt<InjuryArea> = [
  { value: 'neck', label: 'Neck' },
  { value: 'shoulder', label: 'Shoulder' },
  { value: 'elbow_wrist', label: 'Elbow / wrist' },
  { value: 'upper_back', label: 'Upper back' },
  { value: 'lower_back', label: 'Lower back' },
  { value: 'hip', label: 'Hip' },
  { value: 'knee', label: 'Knee' },
  { value: 'ankle_foot', label: 'Ankle / foot' },
  { value: 'other', label: 'Other' },
];

/** A PAR-Q style screen: any yes means the coach checks in (and may ask for medical clearance) first. */
export const PARQ: readonly { key: ParqKey; question: string }[] = [
  { key: 'parq_heart', question: 'Has a doctor ever said you have a heart condition or high blood pressure?' },
  { key: 'parq_chest_pain', question: 'Do you feel pain in your chest at rest, in daily activities, or when you exercise?' },
  { key: 'parq_dizziness', question: 'Do you lose balance because of dizziness, or have you lost consciousness in the last 12 months?' },
  { key: 'parq_chronic', question: 'Have you been diagnosed with another chronic medical condition?' },
  { key: 'parq_medication', question: 'Do you take prescribed medication for a chronic condition?' },
  { key: 'parq_bone_joint', question: 'Do you have a bone, joint or muscle problem that could get worse with more activity?' },
  { key: 'parq_supervision', question: 'Has a doctor said you should only exercise under medical supervision?' },
];

export const DAYS_PER_WEEK = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: String(n) }));
export const SESSION_MINUTES = [20, 30, 45, 60, 90].map((n) => ({ value: n as 20 | 30 | 45 | 60 | 90, label: `${n} min` }));

export const WEEKDAYS: Opt<Weekday> = [
  { value: 'mon', label: 'Mon' },
  { value: 'tue', label: 'Tue' },
  { value: 'wed', label: 'Wed' },
  { value: 'thu', label: 'Thu' },
  { value: 'fri', label: 'Fri' },
  { value: 'sat', label: 'Sat' },
  { value: 'sun', label: 'Sun' },
];

export const TIMES: Opt<DayTime> = [
  { value: 'early', label: 'Before 7' },
  { value: 'morning', label: 'Morning' },
  { value: 'midday', label: 'Midday' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'evening', label: 'Evening' },
];

export const LOCATIONS: Opt<TrainingLocation> = [
  { value: 'gym', label: 'Gym' },
  { value: 'home', label: 'Home' },
  { value: 'outdoors', label: 'Outdoors' },
  { value: 'online', label: 'Online sessions' },
];

export function labelOf<T>(opts: Opt<T>, v: T | null | undefined) {
  return opts.find((o) => o.value === v)?.label ?? null;
}

export function labelsOf<T>(opts: Opt<T>, vs: readonly T[]) {
  return opts.filter((o) => vs.includes(o.value)).map((o) => o.label);
}

/** Field names the server reports (invalid / incomplete) → what the client sees. */
export const FIELD_LABEL: Record<string, string> = {
  goals: 'your goals',
  goal_note: 'the goal note',
  experience: 'training experience',
  activity_level: 'daily activity',
  parq: 'every health question',
  days_per_week: 'days per week',
  birth_year: 'birth year',
  height_cm: 'height',
  weight_kg: 'weight',
  body_fat_pct: 'body fat',
  health_notes: 'the health notes',
  session_minutes: 'session length',
};

export const EMPTY_ANSWERS: ClientAnswers = {
  goals: [],
  goal_note: null,
  experience: null,
  activity_level: null,
  sex: null,
  birth_year: null,
  units: 'metric',
  height_cm: null,
  weight_kg: null,
  body_fat_pct: null,
  injury_areas: [],
  health_notes: null,
  parq_heart: null,
  parq_chest_pain: null,
  parq_dizziness: null,
  parq_chronic: null,
  parq_medication: null,
  parq_bone_joint: null,
  parq_supervision: null,
  days_per_week: null,
  session_minutes: null,
  available_days: [],
  preferred_times: [],
  locations: [],
};

/** The answer fields of a stored row (what save_client_profile accepts back; nothing else). */
export function answersOf(p: ClientProfile | null): ClientAnswers {
  if (!p) return EMPTY_ANSWERS;
  const out = { ...EMPTY_ANSWERS };
  for (const k of Object.keys(EMPTY_ANSWERS) as (keyof ClientAnswers)[]) {
    (out as Record<string, unknown>)[k] = p[k] ?? EMPTY_ANSWERS[k];
  }
  return out;
}

const CM_PER_IN = 2.54;
const KG_PER_LB = 0.45359237;

export function cmToFtIn(cm: number) {
  const totalIn = Math.round(cm / CM_PER_IN);
  return { ft: Math.floor(totalIn / 12), inch: totalIn % 12 };
}
export const ftInToCm = (ft: number, inch: number) => Math.round((ft * 12 + inch) * CM_PER_IN * 10) / 10;
export const kgToLb = (kg: number) => Math.round((kg / KG_PER_LB) * 10) / 10;
export const lbToKg = (lb: number) => Math.round(lb * KG_PER_LB * 10) / 10;

export function formatHeight(cm: number | null, units: ClientAnswers['units']) {
  if (cm == null) return null;
  if (units === 'metric') return `${cm} cm`;
  const { ft, inch } = cmToFtIn(cm);
  return `${ft}′${inch}″`;
}

export function formatWeight(kg: number | null, units: ClientAnswers['units']) {
  if (kg == null) return null;
  return units === 'metric' ? `${kg} kg` : `${kgToLb(kg)} lb`;
}

export type OnboardingStatus = 'not_started' | 'in_progress' | 'done';

export function onboardingStatus(p: Pick<ClientProfile, 'submitted_at'> | null | undefined): OnboardingStatus {
  return !p ? 'not_started' : p.submitted_at ? 'done' : 'in_progress';
}

export const STATUS_LABEL: Record<OnboardingStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  done: 'Onboarded',
};
