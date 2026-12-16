import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';

import { localDate } from '@/lib/cycle';
import { reader } from '@/lib/health-source';
import { supabase } from '@/lib/supabase';
import type { ActivityType, HealthSource } from '@/lib/types';

/**
 * Apple Health / Health Connect import. The platform reader (health-source.ios.ts / .android.ts; health-source.ts
 * elsewhere) reads the phone; this file batches what it read into import_health. The server validates every item and
 * dedupes workouts by sample id, so a re-sync of an overlapping window is safe. Native modules exist only in a
 * development or store build: Expo Go and web show "needs the app".
 */

export type HealthWorkout = {
  id: string;
  type: ActivityType;
  started_at: string;
  duration_s: number;
  distance_m: number | null;
};

/** One local day. A missing value keeps what the server already has. */
export type HealthDayInput = {
  day: string;
  steps?: number | null;
  resting_hr?: number | null;
  hrv_ms?: number | null;
  sleep_min?: number | null;
};

export type HealthRead = { workouts: HealthWorkout[]; days: HealthDayInput[] };

export type HealthReader = {
  source: HealthSource;
  label: string;
  /** Null when usable; otherwise why not ('missing' = Health Connect not installed or needs an update). */
  unavailable(): Promise<'missing' | 'unsupported' | null>;
  /** Asks for read access. iOS never says what was refused, so true only means the sheet was answered. */
  connect(): Promise<boolean>;
  read(from: Date, to: Date): Promise<HealthRead>;
};

export const SOURCE_LABEL: Record<HealthSource, string> = {
  apple_health: 'Apple Health',
  health_connect: 'Health Connect',
};

export type Availability =
  | { ok: true; reader: HealthReader }
  | { ok: false; why: 'web' | 'expo_go' | 'missing' | 'unsupported' };

export async function healthAvailability(): Promise<Availability> {
  if (!reader) return { ok: false, why: 'web' };
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return { ok: false, why: 'expo_go' };
  const why = await reader.unavailable();
  return why ? { ok: false, why } : { ok: true, reader };
}

const FIRST_SYNC_DAYS = 30;
const OVERLAP_MS = 2 * 86_400_000;
const syncKey = (orgId: string, userId: string) => `embody-health-sync:${orgId}:${userId}`;

export async function lastSync(orgId: string, userId: string) {
  const v = await AsyncStorage.getItem(syncKey(orgId, userId));
  return v ? new Date(v) : null;
}

export type SyncResult = { workouts: number; alreadyLogged: number; days: number; skipped: number };

/** Reads since the last sync (less 2 days, so late-arriving samples land) or the last 30 days, then uploads. */
export async function syncHealth(r: HealthReader, orgId: string, userId: string): Promise<SyncResult> {
  const now = new Date();
  const prev = await lastSync(orgId, userId);
  const floor = startOfDay(new Date(now.getTime() - (FIRST_SYNC_DAYS - 1) * 86_400_000));
  const from = prev && prev.getTime() - OVERLAP_MS > floor.getTime() ? startOfDay(new Date(prev.getTime() - OVERLAP_MS)) : floor;
  const { workouts, days } = await r.read(from, now);
  const out: SyncResult = { workouts: 0, alreadyLogged: 0, days: 0, skipped: 0 };
  for (let i = 0; i < Math.max(workouts.length, days.length); i += 400) {
    const { data, error } = await supabase.rpc('import_health', {
      p_source: r.source,
      p_workouts: workouts.slice(i, i + 400),
      p_days: days.slice(i, i + 400),
    });
    if (error) throw new Error(error.message);
    const res = data as { ok: boolean; reason?: string; workouts?: number; already_logged?: number; days?: number; skipped?: number };
    if (!res.ok) throw new Error(res.reason === 'not_client' ? 'Only clients sync health data.' : 'The health data was refused.');
    out.workouts += res.workouts ?? 0;
    out.alreadyLogged += res.already_logged ?? 0;
    out.days += res.days ?? 0;
    out.skipped += res.skipped ?? 0;
  }
  await AsyncStorage.setItem(syncKey(orgId, userId), now.toISOString());
  return out;
}

export function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Local midnights from `from`'s day through `to`'s day. */
export function dayStarts(from: Date, to: Date) {
  const out: Date[] = [];
  for (let d = startOfDay(from); d <= to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) out.push(d);
  return out;
}

/**
 * Minutes asleep per local day of waking (the interval's end). Overlapping intervals (a watch and a phone both
 * recording the same night) are merged first so a night is never counted twice.
 */
export function asleepMinutesByDay(intervals: readonly { start: Date; end: Date }[]) {
  const sorted = intervals.filter((i) => i.end > i.start).sort((a, b) => a.start.getTime() - b.start.getTime());
  const merged: { start: Date; end: Date }[] = [];
  for (const i of sorted) {
    const last = merged[merged.length - 1];
    if (last && i.start <= last.end) {
      if (i.end > last.end) last.end = i.end;
    } else merged.push({ start: i.start, end: i.end });
  }
  const out: Record<string, number> = {};
  for (const m of merged) {
    const day = localDate(m.end);
    out[day] = (out[day] ?? 0) + (m.end.getTime() - m.start.getTime()) / 60_000;
  }
  return out;
}

/** Mean per local day of point samples (resting heart rate, HRV). */
export function dailyMean(samples: readonly { at: Date; value: number }[]) {
  const acc: Record<string, { sum: number; n: number }> = {};
  for (const s of samples) {
    const day = localDate(s.at);
    acc[day] = { sum: (acc[day]?.sum ?? 0) + s.value, n: (acc[day]?.n ?? 0) + 1 };
  }
  return Object.fromEntries(Object.entries(acc).map(([d, a]) => [d, a.sum / a.n]));
}

/** Joins per-day maps into the upload rows, rounding as the server stores them. */
export function toDays(
  days: readonly Date[],
  m: { steps?: Record<string, number>; restingHr?: Record<string, number>; hrv?: Record<string, number>; sleep?: Record<string, number> },
): HealthDayInput[] {
  const r = (v: number | undefined, dp = 0) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(dp)));
  return days
    .map((d) => localDate(d))
    .map((day) => ({
      day,
      steps: r(m.steps?.[day]),
      resting_hr: r(m.restingHr?.[day]),
      hrv_ms: r(m.hrv?.[day], 1),
      sleep_min: r(m.sleep?.[day]),
    }))
    .filter((d) => d.steps != null || d.resting_hr != null || d.hrv_ms != null || d.sleep_min != null);
}
