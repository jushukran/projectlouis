// Mirrors supabase/migrations — update both together. Before writing a query, grep the real column names there.

export type MemberRole = 'owner' | 'staff' | 'customer' | 'pending';

export type Profile = {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  /** The business the user acts in (current_org()). */
  active_org_id: string | null;
  deactivated_at: string | null;
  created_at: string;
};

export type Organization = {
  id: string;
  /** Public link: /join/<slug>. */
  slug: string;
  name: string;
  timezone: string;
  /** #RRGGBB or null for the default palette. */
  brand_primary: string | null;
  brand_accent: string | null;
  brand_header: string | null;
  /** Object name in the public org-assets bucket: `<org_id>/…`. */
  logo_path: string | null;
  /** Link sign-ups become clients instead of pending (set_open_signup, owner only). */
  open_signup: boolean;
  /** Paid features need an entitlement (set_paywall, owner only). Off = everything free. */
  paywall: boolean;
  created_by: string | null;
  created_at: string;
};

/** org_public(slug): what a public page may show about a business. */
export type OrgPublic = Pick<
  Organization,
  'id' | 'slug' | 'name' | 'brand_primary' | 'brand_accent' | 'brand_header' | 'logo_path'
>;

/** The only source of a user's role, per business. */
export type OrgMember = {
  org_id: string;
  user_id: string;
  role: MemberRole;
  deactivated_at: string | null;
  created_at: string;
};

/** org_people view: the current business's members with their membership. */
export type OrgPerson = {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: MemberRole;
  deactivated_at: string | null;
  created_at: string;
};

export type OrgInvite = {
  id: string;
  org_id: string;
  email: string;
  role: Extract<MemberRole, 'staff' | 'customer'>;
  invited_by: string | null;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
};

/** my_invites(): open invites for the signed-in user's email, across businesses. */
export type MyInvite = {
  id: string;
  org_id: string;
  org_name: string;
  role: Extract<MemberRole, 'staff' | 'customer'>;
  expires_at: string;
};

export type SubscriptionStatus =
  | 'comped'
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'incomplete'
  | 'incomplete_expired'
  | 'unpaid'
  | 'paused';

export type OrgSubscription = {
  org_id: string;
  status: SubscriptionStatus;
  trial_ends_at: string | null;
  current_period_end: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  updated_at: string;
};

export type Goal =
  | 'lose_fat'
  | 'build_muscle'
  | 'get_stronger'
  | 'endurance'
  | 'mobility'
  | 'general_health'
  | 'sport'
  | 'rehab'
  | 'confidence';
export type Experience = 'new' | 'beginner' | 'intermediate' | 'advanced';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'very_active';
export type Sex = 'female' | 'male' | 'other' | 'unsaid';
export type Units = 'metric' | 'imperial';
export type InjuryArea =
  | 'neck'
  | 'shoulder'
  | 'elbow_wrist'
  | 'upper_back'
  | 'lower_back'
  | 'hip'
  | 'knee'
  | 'ankle_foot'
  | 'other';
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type DayTime = 'early' | 'morning' | 'midday' | 'afternoon' | 'evening';
export type TrainingLocation = 'gym' | 'home' | 'outdoors' | 'online';
export type ParqKey =
  | 'parq_heart'
  | 'parq_chest_pain'
  | 'parq_dizziness'
  | 'parq_chronic'
  | 'parq_medication'
  | 'parq_bone_joint'
  | 'parq_supervision';

/** What the client fills in (save_client_profile's p_answers: every key, a missing one clears it). */
export type ClientAnswers = {
  goals: Goal[];
  goal_note: string | null;
  experience: Experience | null;
  activity_level: ActivityLevel | null;
  sex: Sex | null;
  birth_year: number | null;
  units: Units;
  /** Always metric in the database; `units` is only how they're shown. */
  height_cm: number | null;
  weight_kg: number | null;
  body_fat_pct: number | null;
  injury_areas: InjuryArea[];
  health_notes: string | null;
  days_per_week: number | null;
  session_minutes: 20 | 30 | 45 | 60 | 90 | null;
  available_days: Weekday[];
  preferred_times: DayTime[];
  locations: TrainingLocation[];
} & Record<ParqKey, boolean | null>;

/** client_profiles: one client's intake in one business (team: all; a client: their own). */
export type ClientProfile = ClientAnswers & {
  id: string;
  org_id: string;
  user_id: string;
  /** Any health-screen yes: the coach follows up before training. */
  parq_flag: boolean;
  /** Onboarding finished (server time); null = in progress. */
  submitted_at: string | null;
  updated_at: string;
  created_at: string;
};

/** Expected refusals from RPCs come back as values, not errors. */
export type RpcResult = { ok: true } | { ok: false; reason: string; field?: string; missing?: string[] };

// ───────────── Programs (supabase/migrations/*_programs.sql) ─────────────

export type Muscle =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'core'
  | 'glutes'
  | 'quads'
  | 'hamstrings'
  | 'calves'
  | 'full_body'
  | 'cardio';
export type Equipment =
  | 'none'
  | 'dumbbell'
  | 'barbell'
  | 'kettlebell'
  | 'machine'
  | 'cable'
  | 'band'
  | 'bench'
  | 'pullup_bar'
  | 'cardio_machine'
  | 'other';
export type Measure = 'reps' | 'time';
export type Effort = 'easy' | 'moderate' | 'hard' | 'max';
export type RestSeconds = 0 | 30 | 45 | 60 | 90 | 120 | 180 | 240 | 300;

/** exercises: the business's library (team: all; a client: those in their workouts or logs). */
export type Exercise = {
  id: string;
  org_id: string;
  name: string;
  muscles: Muscle[];
  equipment: Equipment[];
  measure: Measure;
  cues: string | null;
  /** https only. */
  video_url: string | null;
  archived: boolean;
  created_at: string;
};

export type Program = {
  id: string;
  org_id: string;
  name: string;
  access: ContentAccess;
  description: string | null;
  weeks: number | null;
  archived: boolean;
  created_at: string;
};

export type Workout = {
  id: string;
  org_id: string;
  program_id: string;
  name: string;
  position: number;
  notes: string | null;
  created_at: string;
};

/** workout_exercises: one exercise in a workout. Exactly one of reps / seconds; reps_max > reps makes a range. */
export type WorkoutEntry = {
  id: string;
  org_id: string;
  workout_id: string;
  exercise_id: string;
  position: number;
  sets: number;
  reps: number | null;
  reps_max: number | null;
  seconds: number | null;
  effort: Effort | null;
  load_kg: number | null;
  rest_seconds: RestSeconds | null;
  notes: string | null;
  created_at: string;
};

/** program_assignments: written only by assign_program; ended_at null = the client's current program. */
export type ProgramAssignment = {
  id: string;
  org_id: string;
  program_id: string;
  user_id: string;
  started_at: string;
  ended_at: string | null;
};

/** workout_sessions: written only by start_workout / finish_workout (server stamps). */
export type WorkoutSession = {
  id: string;
  org_id: string;
  user_id: string;
  /** Null once the coach deletes the workout; workout_name keeps what it was called. */
  workout_id: string | null;
  workout_name: string;
  started_at: string;
  completed_at: string | null;
};

/** set_logs: written only by log_set. */
export type SetLog = {
  id: string;
  org_id: string;
  session_id: string;
  workout_exercise_id: string | null;
  exercise_id: string;
  set_no: number;
  reps: number | null;
  seconds: number | null;
  load_kg: number | null;
  done: boolean;
  logged_at: string;
};

// ───────────── Cycle tracking (supabase/migrations/*_cycle.sql) ─────────────

export type CycleStatus = 'regular' | 'irregular' | 'not_applicable';
export type CycleReason = 'pregnant' | 'menopause' | 'hormonal_contraception' | 'other';
export type Flow = 'spotting' | 'light' | 'medium' | 'heavy';
export type Symptom =
  | 'cramps'
  | 'bloating'
  | 'headache'
  | 'breast_tenderness'
  | 'acne'
  | 'cravings'
  | 'low_energy'
  | 'high_energy'
  | 'mood_low'
  | 'irritable'
  | 'mood_great'
  | 'poor_sleep'
  | 'high_libido';
export type Mucus = 'dry' | 'sticky' | 'creamy' | 'watery' | 'egg_white';
export type LhTest = 'negative' | 'positive';
export type CyclePhase = 'menstrual' | 'follicular' | 'ovulatory' | 'luteal';
export type CycleTopic = 'nutrition' | 'training' | 'self_care';

/** cycle_settings: one per client membership (a client: own; the team: only while share_with_team). */
export type CycleSettings = {
  id: string;
  org_id: string;
  user_id: string;
  /** null = never answered (logging a day creates the row). */
  status: CycleStatus | null;
  /** Only with not_applicable. */
  reason: CycleReason | null;
  share_with_team: boolean;
  updated_at: string;
  created_at: string;
};

/** cycle_days: one per client per local date; written only by log_cycle_day. */
export type CycleDay = {
  id: string;
  org_id: string;
  user_id: string;
  /** The client's local date, 'YYYY-MM-DD'. */
  day: string;
  flow: Flow | null;
  symptoms: Symptom[];
  mucus: Mucus | null;
  lh_test: LhTest | null;
  /** Basal body temperature, °C to 2 decimals (PostgREST returns numeric as a number). */
  bbt_c: number | null;
  updated_at: string;
  created_at: string;
};

/** cycle_guidance: one block per (phase, topic) per business (team writes, clients read). */
export type CycleGuidance = {
  id: string;
  org_id: string;
  phase: CyclePhase;
  topic: CycleTopic;
  access: ContentAccess;
  title: string;
  body: string;
  updated_at: string;
  created_at: string;
};

export type ResourceTopic = 'nutrition' | 'recipes' | 'training' | 'cycle' | 'mindset' | 'webinar';
export type ResourceAudience = 'draft' | 'all' | 'selected';
export type ResourceMime = 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp';

/** A library item: a private Storage file (`<org_id>/<id>/<file_name>`) or a link. Team writes; clients read published. */
export type Resource = {
  id: string;
  org_id: string;
  title: string;
  access: ContentAccess;
  description: string | null;
  kind: 'file' | 'link';
  url: string | null;
  file_path: string | null;
  file_name: string | null;
  mime_type: ResourceMime | null;
  topics: ResourceTopic[];
  phase: CyclePhase | null;
  audience: ResourceAudience;
  updated_at: string;
  created_at: string;
};

/** Who a resource with audience 'selected' is shared with. */
export type ResourceShare = {
  id: string;
  org_id: string;
  resource_id: string;
  user_id: string;
  created_at: string;
};

/** A class or webinar. starts_at is shown in organizations.timezone. booked_count: computed field (select it by name). */
export type ClassSession = {
  id: string;
  org_id: string;
  title: string;
  access: ContentAccess;
  description: string | null;
  starts_at: string;
  duration_min: number;
  online_url: string | null;
  location: string | null;
  capacity: number;
  canceled_at: string | null;
  updated_at: string;
  created_at: string;
  booked_count?: number;
};

/** RPC only: book_class / cancel_booking. Clients see their own; the team sees all. */
export type ClassBooking = {
  id: string;
  org_id: string;
  class_id: string;
  user_id: string;
  created_at: string;
};

export type GoalMetric = 'weight' | 'body_fat' | 'waist' | 'lift' | 'habit' | 'custom';
export type GoalStatus = 'active' | 'achieved' | 'dropped';

/** A client's goal. The client writes their own; the team writes any client's. Values stored metric (kg, %, cm). */
export type ClientGoal = {
  id: string;
  org_id: string;
  user_id: string;
  title: string;
  metric: GoalMetric;
  /** Only for custom goals. */
  unit: string | null;
  start_value: number | null;
  target_value: number;
  /** For lift / habit / custom; weight / body_fat / waist goals read the latest body_metrics row. */
  current_value: number | null;
  due_on: string | null;
  status: GoalStatus;
  /** Server-stamped. */
  achieved_at: string | null;
  created_by: string | null;
  updated_at: string;
  created_at: string;
};

/** One day of measurements (client's local date), stored metric. Written only by log_body_metrics. */
export type BodyMetrics = {
  id: string;
  org_id: string;
  user_id: string;
  measured_on: string;
  weight_kg: number | null;
  body_fat_pct: number | null;
  waist_cm: number | null;
  hips_cm: number | null;
  chest_cm: number | null;
  arm_cm: number | null;
  thigh_cm: number | null;
  updated_at: string;
  created_at: string;
};

export type PhotoPose = 'front' | 'side' | 'back' | 'other';

/** A progress photo: private Storage object `<org_id>/<user_id>/<id>.<ext>`. The client writes; the team reads. */
export type ProgressPhoto = {
  id: string;
  org_id: string;
  user_id: string;
  taken_on: string;
  pose: PhotoPose;
  file_path: string;
  created_at: string;
};

export type WorkoutsDone = 'all' | 'most' | 'some' | 'none';

/** One per client per week (week_start = Monday in organizations.timezone). submit_check_in / reply_check_in only. */
export type CheckIn = {
  id: string;
  org_id: string;
  user_id: string;
  week_start: string;
  energy: number;
  sleep: number;
  stress: number;
  mood: number;
  nutrition: number;
  workouts: WorkoutsDone;
  note: string | null;
  coach_reply: string | null;
  replied_by: string | null;
  replied_at: string | null;
  submitted_at: string;
};

/** A message in a client's thread (client_id). send_message only. */
export type Message = {
  id: string;
  org_id: string;
  client_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

/** client_flags(): the facts behind the compliance flags, per client (team only). */
export type ClientFlags = {
  user_id: string;
  last_check_in: string | null;
  workouts_week: number;
  has_program: boolean;
  last_metric: string | null;
  week_start: string;
};

export type ChallengeMetric = 'workouts' | 'check_ins' | 'habit' | 'distance';
export type ChallengeAudience = 'draft' | 'all' | 'selected';

/** A group challenge; dates are local dates in organizations.timezone (inclusive). Ended = ends_on before today. */
export type Challenge = {
  id: string;
  org_id: string;
  title: string;
  description: string | null;
  metric: ChallengeMetric;
  starts_on: string;
  ends_on: string;
  audience: ChallengeAudience;
  updated_at: string;
  created_at: string;
};

/** join_challenge / leave_challenge only. */
export type ChallengeParticipant = {
  id: string;
  org_id: string;
  challenge_id: string;
  user_id: string;
  joined_at: string;
};

/** A habit tick for one local day. tick_challenge only. */
export type ChallengeTick = {
  id: string;
  org_id: string;
  challenge_id: string;
  user_id: string;
  day: string;
  created_at: string;
};

/** challenge_leaderboard(): user_id is null for clients; name is a first name or 'A member' for clients. */
export type LeaderboardRow = {
  rank: number;
  user_id: string | null;
  name: string;
  score: number;
  is_me: boolean;
};

// ───────────────────────── Freemium (phase 6) ─────────────────────────

/** free = anyone it is published to; premium = needs the matching feature when the paywall is on. */
export type ContentAccess = 'free' | 'premium';
/** 'premium' grants every other feature. */
export type EntitlementFeature = 'premium' | 'programs' | 'guidance' | 'library' | 'classes' | 'coaching';
export type PaidFeature = Exclude<EntitlementFeature, 'premium'>;
export type EntitlementSource = 'stripe' | 'apple' | 'google' | 'comp';

/** comp_client / end_comp (owner) only; store sources come later. expires_at null = no end. */
export type ClientEntitlement = {
  id: string;
  org_id: string;
  user_id: string;
  feature: EntitlementFeature;
  source: EntitlementSource;
  expires_at: string | null;
  updated_at: string;
  created_at: string;
};

/** my_access(): the caller's features in the current business (all true while the paywall is off, and for the team). */
export type MyAccess = { paywall: boolean } & Record<PaidFeature, boolean>;

/** locked_content(): premium items the calling client could unlock. Titles only, never urls or files. */
export type LockedItem = {
  kind: 'resource' | 'guidance' | 'program';
  id: string;
  title: string;
  detail: string | null;
  phase: CyclePhase | null;
  topic: string | null;
};

// ───────────────────────── Activity tracking (phase 7) ─────────────────────────

export type ActivityType = 'run' | 'walk' | 'hike' | 'ride' | 'swim' | 'yoga' | 'strength' | 'other';
export type ActivitySource = 'manual' | 'gps' | HealthSource;
export type HealthSource = 'apple_health' | 'health_connect';

/** One session of a client (log_activity / delete_activity only). started_at is the device's, validated by the server. */
export type Activity = {
  id: string;
  org_id: string;
  user_id: string;
  type: ActivityType;
  source: ActivitySource;
  started_at: string;
  duration_s: number;
  distance_m: number | null;
  note: string | null;
  /** The device's sample id of an imported workout (apple_health / health_connect only; unique per client + source). */
  external_id: string | null;
  created_at: string;
};

export type Animal = 'cheetah' | 'lioness' | 'elephant' | 'wolf' | 'turtle' | 'dolphin' | 'owl' | 'hare';

/** The animal a client picked (set_avatar only). */
export type ClientAvatar = { id: string; org_id: string; user_id: string; animal: Animal; updated_at: string };

export type MilestoneKind =
  | 'workouts_1' | 'workouts_10' | 'workouts_25' | 'workouts_50'
  | 'lift_1000' | 'lift_5000' | 'lift_25000'
  | 'run_mile' | 'run_5k' | 'foot_marathon' | 'swim_1'
  | 'check_ins_4' | 'goal_1';

/** Something a client reached (claim_milestones only, counted by the server). */
export type ClientMilestone = { id: string; org_id: string; user_id: string; kind: MilestoneKind; earned_at: string };

/** The track of a gps activity (encoded polyline, precision 5). The team reads it only while the client shares routes. */
export type ActivityRoute = {
  id: string;
  org_id: string;
  activity_id: string;
  polyline: string;
};

/** set_activity_sharing / set_health_sharing only. No row = routes not shared, health days shared. */
export type ActivitySettings = {
  id: string;
  org_id: string;
  user_id: string;
  share_routes: boolean;
  share_health: boolean;
  updated_at: string;
};

// ───────────────────────── Wearables (phase 8) ─────────────────────────

/** One local day from Apple Health / Health Connect (import_health / clear_health_days only). HRV is SDNN on Apple, RMSSD on Android. */
export type HealthDay = {
  id: string;
  org_id: string;
  user_id: string;
  source: HealthSource;
  day: string;
  steps: number | null;
  resting_hr: number | null;
  hrv_ms: number | null;
  sleep_min: number | null;
  updated_at: string;
};

// ───────────────────────── Coach assignment + Insights ─────────────────────────

/** One coach (owner or staff) per client; written only by the owner through assign_coach. */
export type ClientCoach = {
  id: string;
  org_id: string;
  client_id: string;
  coach_id: string;
  assigned_by: string | null;
  created_at: string;
};

export type InsightsDays = 7 | 30 | 90;
export type InsightsWeek = { week_start: string; assigned: number; completed: number };

/** team_insights(p_days): scoped to the clients the caller sees (owner all, staff assigned). */
export type InsightsClient = {
  user_id: string;
  name: string;
  coach_id: string | null;
  joined_at: string;
  onboarded: boolean;
  premium: boolean;
  last_active: string | null;
  at_risk: boolean;
  active: boolean;
  streak: number;
  in_challenge: boolean;
  done: number;
  planned: number;
  weeks: InsightsWeek[];
};

export type InsightsCoach = {
  coach_id: string | null;
  name: string;
  role: MemberRole | null;
  clients: number;
  active: number;
  at_risk: number;
  done: number;
  planned: number;
};

export type Insights = {
  ok: true;
  days: InsightsDays;
  since: string;
  today: string;
  paywall: boolean;
  totals: {
    clients: number;
    active: number;
    new_this_month: number;
    onboarded: number;
    at_risk: number;
    premium: number;
    in_challenge: number;
    with_streak: number;
    workouts_done: number;
    workouts_planned: number;
    challenges: number;
  };
  classes: { classes: number; capacity: number; booked: number };
  weeks: InsightsWeek[];
  clients: InsightsClient[];
  /** Owner only (null for staff); coach_id null = unassigned. */
  coaches: InsightsCoach[] | null;
};
