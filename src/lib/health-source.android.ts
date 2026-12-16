import { localDate } from '@/lib/cycle';
import { asleepMinutesByDay, dailyMean, dayStarts, toDays, type HealthReader, type HealthWorkout } from '@/lib/health';
import type { ActivityType } from '@/lib/types';

/**
 * Android Health Connect (Wear OS, Samsung, Fitbit, Garmin Connect and others write here). Imported on first use:
 * Expo Go has no Health Connect module. Needs minSdk 26 (expo-build-properties) and the READ_* permissions in app.json.
 */
const hc = () => import('react-native-health-connect');

const RECORDS = ['ExerciseSession', 'Steps', 'Distance', 'RestingHeartRate', 'HeartRateVariabilityRmssd', 'SleepSession'] as const;

// ExerciseType values (androidx.health.connect.client.records.ExerciseSessionRecord).
const TYPES: Record<number, ActivityType> = {
  56: 'run',
  57: 'run', // treadmill
  79: 'walk',
  37: 'hike',
  8: 'ride',
  73: 'swim',
  74: 'swim',
  83: 'yoga',
  48: 'yoga', // pilates
  70: 'strength',
  81: 'strength',
};
const WITH_DISTANCE = new Set<ActivityType>(['run', 'walk', 'hike', 'ride', 'swim']);

// SleepStageType: 2 sleeping, 4 light, 5 deep, 6 REM. 0 unknown, 1 awake and 3 out of bed are not sleep.
const ASLEEP = new Set([2, 4, 5, 6]);

/** SdkAvailabilityStatus.SDK_AVAILABLE */
const SDK_AVAILABLE = 3;

let ready: Promise<boolean> | null = null;
const init = async () => {
  const m = await hc();
  ready ??= m.initialize();
  if (!(await ready)) throw new Error('Health Connect could not start.');
  return m;
};

export const reader: HealthReader = {
  source: 'health_connect',
  label: 'Health Connect',
  async unavailable() {
    const { getSdkStatus } = await hc();
    return (await getSdkStatus()) === SDK_AVAILABLE ? null : 'missing';
  },
  async connect() {
    const { requestPermission } = await init();
    const granted = await requestPermission(RECORDS.map((recordType) => ({ accessType: 'read' as const, recordType })));
    return granted.length > 0;
  },
  async read(from, to) {
    const { readRecords, aggregateRecord } = await init();
    const range = { operator: 'between' as const, startTime: from.toISOString(), endTime: to.toISOString() };
    const all = async <T extends (typeof RECORDS)[number]>(type: T) => {
      const out = [];
      let pageToken: string | undefined;
      do {
        const page = await readRecords(type, { timeRangeFilter: range, pageToken, pageSize: 1000 });
        out.push(...page.records);
        pageToken = page.pageToken || undefined;
      } while (pageToken);
      return out;
    };

    const sessions = (await all('ExerciseSession')).slice(-500);
    const workouts: HealthWorkout[] = [];
    for (const s of sessions) {
      const start = new Date(s.startTime);
      const end = new Date(s.endTime);
      const type = TYPES[s.exerciseType] ?? 'other';
      let distance: number | null = null;
      if (WITH_DISTANCE.has(type)) {
        const d = await aggregateRecord({
          recordType: 'Distance',
          timeRangeFilter: { operator: 'between', startTime: s.startTime, endTime: s.endTime },
        });
        distance = d.DISTANCE?.inMeters ? Math.round(d.DISTANCE.inMeters) : null;
      }
      workouts.push({
        id: s.metadata?.id ?? `${s.startTime}/${s.exerciseType}`,
        type,
        started_at: start.toISOString(),
        duration_s: Math.round((end.getTime() - start.getTime()) / 1000),
        distance_m: distance,
      });
    }

    // Steps per local day: one aggregate per day so day boundaries follow the phone's time zone (and overlapping
    // writers, e.g. phone + watch, are deduplicated by Health Connect).
    const days = dayStarts(from, to);
    const steps: Record<string, number> = {};
    for (const d of days) {
      const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
      const a = await aggregateRecord({
        recordType: 'Steps',
        timeRangeFilter: { operator: 'between', startTime: d.toISOString(), endTime: (next < to ? next : to).toISOString() },
      });
      if (a.COUNT_TOTAL) steps[localDate(d)] = a.COUNT_TOTAL;
    }

    const [rhr, hrv, sleeps] = await Promise.all([all('RestingHeartRate'), all('HeartRateVariabilityRmssd'), all('SleepSession')]);
    const asleep = sleeps.flatMap((s) =>
      s.stages?.length
        ? s.stages.filter((st) => ASLEEP.has(st.stage)).map((st) => ({ start: new Date(st.startTime), end: new Date(st.endTime) }))
        : [{ start: new Date(s.startTime), end: new Date(s.endTime) }],
    );
    return {
      workouts,
      days: toDays(days, {
        steps,
        restingHr: dailyMean(rhr.map((r) => ({ at: new Date(r.time), value: r.beatsPerMinute }))),
        hrv: dailyMean(hrv.map((r) => ({ at: new Date(r.time), value: r.heartRateVariabilityMillis }))),
        sleep: asleepMinutesByDay(asleep),
      }),
    };
  },
};
