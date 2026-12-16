import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { addDays } from '@/lib/cycle';
import { kgToLb } from '@/lib/intake';
import { readBytes } from '@/lib/read-bytes';
import { supabase } from '@/lib/supabase';
import type { BodyMetrics, ClientFlags, ClientGoal, GoalMetric, PhotoPose, WorkoutsDone } from '@/lib/types';

// Option values mirror the CHECK lists in supabase/migrations/*_monitoring.sql.

export type Units = 'metric' | 'imperial';
export const PHOTOS_BUCKET = 'progress-photos';
const PHOTO_EDGE = 1600;
const CM_PER_IN = 2.54;
const KG_PER_LB = 0.45359237;

export const GOAL_METRICS: readonly { value: GoalMetric; label: string }[] = [
  { value: 'weight', label: 'Weight' },
  { value: 'body_fat', label: 'Body fat' },
  { value: 'waist', label: 'Waist' },
  { value: 'lift', label: 'A lift' },
  { value: 'habit', label: 'Habit' },
  { value: 'custom', label: 'Other' },
];

/** Goals whose progress comes from the latest body_metrics row (not current_value). */
export const METRIC_FROM_BODY: Partial<Record<GoalMetric, keyof BodyMetrics>> = {
  weight: 'weight_kg',
  body_fat: 'body_fat_pct',
  waist: 'waist_cm',
};

export const POSES: readonly { value: PhotoPose; label: string }[] = [
  { value: 'front', label: 'Front' },
  { value: 'side', label: 'Side' },
  { value: 'back', label: 'Back' },
  { value: 'other', label: 'Other' },
];

export const WORKOUTS: readonly { value: WorkoutsDone; label: string }[] = [
  { value: 'all', label: 'All of them' },
  { value: 'most', label: 'Most' },
  { value: 'some', label: 'Some' },
  { value: 'none', label: 'None' },
];

export type Scale = 'energy' | 'sleep' | 'stress' | 'mood' | 'nutrition';
/** 1–5 scales of the weekly check-in, with the words at each end. */
export const SCALES: readonly { key: Scale; label: string; low: string; high: string }[] = [
  { key: 'energy', label: 'Energy', low: 'Drained', high: 'Buzzing' },
  { key: 'sleep', label: 'Sleep', low: 'Poor', high: 'Great' },
  { key: 'stress', label: 'Stress', low: 'Calm', high: 'Very high' },
  { key: 'mood', label: 'Mood', low: 'Low', high: 'Great' },
  { key: 'nutrition', label: 'Eating to plan', low: 'Off track', high: 'Spot on' },
];
export const SCALE_OPTIONS = [1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }));

/** Body measurements the client can log, stored in cm (weight in kg, body fat in %). */
export const MEASURES: readonly { key: keyof BodyMetrics & `${string}_cm`; label: string }[] = [
  { key: 'waist_cm', label: 'Waist' },
  { key: 'hips_cm', label: 'Hips' },
  { key: 'chest_cm', label: 'Chest' },
  { key: 'arm_cm', label: 'Arm' },
  { key: 'thigh_cm', label: 'Thigh' },
];

// ───────────────────────── Units (stored metric; shown per client_profiles.units) ─────────────────────────

export type Kind = 'mass' | 'length' | 'percent' | 'count' | 'custom';

export function kindOf(metric: GoalMetric): Kind {
  return metric === 'weight' || metric === 'lift'
    ? 'mass'
    : metric === 'waist'
      ? 'length'
      : metric === 'body_fat'
        ? 'percent'
        : metric === 'habit'
          ? 'count'
          : 'custom';
}

export function unitLabel(kind: Kind, units: Units, custom?: string | null) {
  if (kind === 'mass') return units === 'metric' ? 'kg' : 'lb';
  if (kind === 'length') return units === 'metric' ? 'cm' : 'in';
  if (kind === 'percent') return '%';
  if (kind === 'count') return 'days/week';
  return custom ?? '';
}

/** Stored → shown. */
export function toDisplay(v: number | null, kind: Kind, units: Units) {
  if (v == null) return null;
  if (units === 'imperial' && kind === 'mass') return kgToLb(v);
  if (units === 'imperial' && kind === 'length') return Math.round((v / CM_PER_IN) * 10) / 10;
  return v;
}

/** Shown → stored, to 2 decimals (goals keep 2, so 160 lb shows as 160 again; metrics keep 2 as well). */
export function fromDisplay(v: number | null, kind: Kind, units: Units) {
  if (v == null) return null;
  if (units === 'imperial' && kind === 'mass') return Math.round(v * KG_PER_LB * 100) / 100;
  if (units === 'imperial' && kind === 'length') return Math.round(v * CM_PER_IN * 100) / 100;
  return v;
}

/** A typed number, or null when empty; NaN when it isn't a number. */
export function parseNum(s: string) {
  const t = s.trim().replace(',', '.');
  return t === '' ? null : Number(t);
}

export function formatValue(v: number | null, kind: Kind, units: Units, custom?: string | null) {
  const d = toDisplay(v, kind, units);
  if (d == null) return '—';
  const u = unitLabel(kind, units, custom);
  return kind === 'percent' ? `${d}%` : `${d}${u ? ` ${u}` : ''}`;
}

/** The goal's current value: the latest metric for body goals, else what was entered. */
export function currentOf(goal: ClientGoal, latest: BodyMetrics | null) {
  const col = METRIC_FROM_BODY[goal.metric];
  if (col) {
    const v = latest?.[col];
    return typeof v === 'number' ? v : null;
  }
  return goal.current_value;
}

/** 0–1 of the way from start to target (works for losing and gaining), or null without a start. */
export function progressOf(goal: ClientGoal, current: number | null) {
  if (goal.start_value == null || current == null || goal.target_value === goal.start_value) return null;
  return Math.max(0, Math.min(1, (current - goal.start_value) / (goal.target_value - goal.start_value)));
}

// ───────────────────────── Compliance flags ─────────────────────────

export type Flag = 'check_in' | 'workout' | 'metrics';
export const FLAG_LABEL: Record<Flag, string> = {
  check_in: 'Missed check-in',
  workout: 'No workout this week',
  metrics: 'No recent metrics',
};

/**
 * Missed check-in: none this week or last week. No workout: has a program, nothing finished since Monday.
 * No recent metrics: nothing logged in the two weeks before this week.
 */
export function flagsOf(f: ClientFlags): Flag[] {
  const out: Flag[] = [];
  if (!f.last_check_in || f.last_check_in < addDays(f.week_start, -7)) out.push('check_in');
  if (f.has_program && f.workouts_week === 0) out.push('workout');
  if (!f.last_metric || f.last_metric < addDays(f.week_start, -14)) out.push('metrics');
  return out;
}

// ───────────────────────── Photos ─────────────────────────

/**
 * Lets the client pick a photo, shrinks it to 1600 px JPEG, inserts the row (RLS: own) and uploads it to
 * `<org>/<user>/<id>.jpg` (storage policy: own folder, for an existing row). Returns false if cancelled.
 */
export async function addProgressPhoto(orgId: string, userId: string, takenOn: string, pose: PhotoPose) {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false });
  if (result.canceled || !result.assets?.length) return false;
  const asset = result.assets[0];

  let uri: string;
  try {
    const ctx = ImageManipulator.manipulate(asset.uri);
    if (Math.max(asset.width, asset.height) > PHOTO_EDGE) {
      ctx.resize(asset.width >= asset.height ? { width: PHOTO_EDGE } : { height: PHOTO_EDGE });
    }
    const image = await ctx.renderAsync();
    uri = (await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri;
  } catch (e) {
    console.error('[monitoring] photo processing failed', e);
    throw new Error("Couldn't prepare that photo. Try a JPEG or PNG.");
  }
  const id = newId();
  const path = `${orgId}/${userId}/${id}.jpg`;
  const { error: rowError } = await supabase
    .from('progress_photos')
    .insert({ id, user_id: userId, taken_on: takenOn, pose, file_path: path });
  if (rowError) throw new Error(rowError.message);
  const bytes = await readBytes(uri);
  const { error } = await supabase.storage.from(PHOTOS_BUCKET).upload(path, bytes, { contentType: 'image/jpeg' });
  if (error) {
    const { error: undo } = await supabase.from('progress_photos').delete().eq('id', id);
    if (undo) console.error('[monitoring] removing the photo row after a failed upload failed', undo);
    throw new Error(`Upload failed: ${error.message}`);
  }
  return true;
}

/** A random v4 id: the app names the Storage object before the row exists (as in the library). */
function newId() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const n = (Math.random() * 16) | 0;
    return (ch === 'x' ? n : (n & 0x3) | 0x8).toString(16);
  });
}

/** Signed URLs (10 min) for photo paths the caller can read; missing ones are left out. */
export async function photoUrls(paths: string[]) {
  if (!paths.length) return new Map<string, string>();
  const { data, error } = await supabase.storage.from(PHOTOS_BUCKET).createSignedUrls(paths, 60 * 10);
  if (error) throw new Error(error.message);
  return new Map((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl]));
}

/** The client removes a photo: the file first (so no orphan stays readable), then the row. */
export async function deleteProgressPhoto(id: string, path: string) {
  const { error } = await supabase.storage.from(PHOTOS_BUCKET).remove([path]);
  if (error) throw new Error(error.message);
  const { error: rowError } = await supabase.from('progress_photos').delete().eq('id', id);
  if (rowError) throw new Error(rowError.message);
}
