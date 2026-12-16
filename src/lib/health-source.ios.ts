import { localDate } from '@/lib/cycle';
import { asleepMinutesByDay, dayStarts, startOfDay, toDays, type HealthReader, type HealthWorkout } from '@/lib/health';
import type { ActivityType } from '@/lib/types';

/**
 * Apple Health (HealthKit; Apple Watch data lands here). The module is imported on first use, not at load: Expo Go
 * has no HealthKit module and would crash at startup otherwise (health.ts never calls this in Expo Go).
 */
const hk = () => import('@kingstinct/react-native-healthkit');

const READ = [
  'HKWorkoutTypeIdentifier',
  'HKQuantityTypeIdentifierStepCount',
  'HKQuantityTypeIdentifierRestingHeartRate',
  'HKQuantityTypeIdentifierHeartRateVariabilitySDNN',
  'HKCategoryTypeIdentifierSleepAnalysis',
] as const;

// WorkoutActivityType raw values (HKWorkoutActivityType).
const TYPES: Record<number, ActivityType> = {
  37: 'run',
  52: 'walk',
  24: 'hike',
  13: 'ride',
  46: 'swim',
  57: 'yoga',
  66: 'yoga', // pilates
  20: 'strength',
  50: 'strength',
};

// CategoryValueSleepAnalysis: 1 asleep (unspecified), 3 core, 4 deep, 5 REM. 0 in bed and 2 awake are not sleep.
const ASLEEP = new Set([1, 3, 4, 5]);

const METRES: Record<string, number> = { m: 1, km: 1000, mi: 1609.344, yd: 0.9144, ft: 0.3048 };

export const reader: HealthReader = {
  source: 'apple_health',
  label: 'Apple Health',
  async unavailable() {
    const { isHealthDataAvailable } = await hk();
    return isHealthDataAvailable() ? null : 'unsupported';
  },
  async connect() {
    const { requestAuthorization } = await hk();
    return requestAuthorization({ toRead: READ });
  },
  async read(from, to) {
    const { queryWorkoutSamples, queryStatisticsCollectionForQuantity, queryCategorySamples } = await hk();
    const filter = { date: { startDate: from, endDate: to } };

    const raw = await queryWorkoutSamples({ limit: 500, ascending: true, filter });
    const workouts: HealthWorkout[] = raw.map((w) => {
      const dist = w.totalDistance;
      const m = dist ? dist.quantity * (METRES[dist.unit] ?? 1) : null;
      return {
        id: w.uuid,
        type: TYPES[w.workoutActivityType as number] ?? 'other',
        started_at: w.startDate.toISOString(),
        duration_s: Math.round((w.endDate.getTime() - w.startDate.getTime()) / 1000),
        distance_m: m != null && m > 0 ? Math.round(m) : null,
      };
    });

    const anchor = startOfDay(from);
    const perDay = async (
      id: 'HKQuantityTypeIdentifierStepCount' | 'HKQuantityTypeIdentifierRestingHeartRate' | 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN',
      stat: 'cumulativeSum' | 'discreteAverage',
      unit: string,
    ) => {
      const rows = await queryStatisticsCollectionForQuantity(id, [stat], anchor, { day: 1 }, { filter, unit });
      const out: Record<string, number> = {};
      for (const r of rows) {
        const q = stat === 'cumulativeSum' ? r.sumQuantity : r.averageQuantity;
        if (r.startDate && q) out[localDate(r.startDate)] = q.quantity;
      }
      return out;
    };
    const [steps, restingHr, hrv, sleepRaw] = await Promise.all([
      perDay('HKQuantityTypeIdentifierStepCount', 'cumulativeSum', 'count'),
      perDay('HKQuantityTypeIdentifierRestingHeartRate', 'discreteAverage', 'count/min'),
      perDay('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', 'discreteAverage', 'ms'),
      queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', { limit: 0, filter }),
    ]);
    const sleep = asleepMinutesByDay(
      sleepRaw.filter((s) => ASLEEP.has(s.value as number)).map((s) => ({ start: s.startDate, end: s.endDate })),
    );
    return { workouts, days: toDays(dayStarts(from, to), { steps, restingHr, hrv, sleep }) };
  },
};

