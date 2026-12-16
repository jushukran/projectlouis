import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { haversine, type Point } from '@/lib/activity';
import type { ActivityType } from '@/lib/types';

/**
 * The GPS recording in progress, outside React: the background location task (src/lib/recorder.ts) feeds it while no
 * screen is mounted. Saved to AsyncStorage on every change, so a recording survives the app being closed; `tracking`
 * is not saved (after a restart the client resumes or finishes it).
 */
export type Recording = {
  status: 'idle' | 'recording' | 'stopped';
  type: ActivityType;
  startedAt: number;
  endedAt: number | null;
  points: Point[];
  distanceM: number;
  background: boolean;
  tracking: boolean;
};

export type Fix = { lat: number; lng: number; t: number; accuracy: number | null };

const KEY = 'embody.recording';
const IDLE: Recording = {
  status: 'idle',
  type: 'run',
  startedAt: 0,
  endedAt: null,
  points: [],
  distanceM: 0,
  background: false,
  tracking: false,
};

let state: Recording = IDLE;
const listeners = new Set<() => void>();

let savedAt = 0;

function set(next: Recording) {
  const statusChanged = next.status !== state.status;
  state = next;
  listeners.forEach((l) => l());
  // New points are saved at most every 10 s; status changes at once.
  if (!statusChanged && Date.now() - savedAt < 10000) return;
  savedAt = Date.now();
  const { tracking: _tracking, ...saved } = next;
  (next.status === 'idle' ? AsyncStorage.removeItem(KEY) : AsyncStorage.setItem(KEY, JSON.stringify(saved))).catch((e) =>
    console.warn('Couldn’t save the recording', e),
  );
}

AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (raw && state.status === 'idle') set({ ...IDLE, ...(JSON.parse(raw) as Partial<Recording>), tracking: false });
  })
  .catch((e) => console.warn('Couldn’t restore the recording', e));

export function useRecording() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

export function beginRecording(type: ActivityType, background: boolean, now: number) {
  set({ ...IDLE, status: 'recording', type, startedAt: now, background, tracking: true });
}

export function setTracking(tracking: boolean, background = state.background) {
  set({ ...state, tracking, background });
}

export function stopRecording(now: number) {
  if (state.status === 'recording') set({ ...state, status: 'stopped', endedAt: now, tracking: false });
}

export function clearRecording() {
  set(IDLE);
}

// Fixes worse than this (metres) are noise; closer than MIN_STEP to the last point is standing still; faster than
// MAX_SPEED (m/s) from the last point is a jump.
const MAX_ACCURACY = 40;
const MIN_STEP = 3;
const MAX_SPEED = 60;

/** Adds location fixes to the recording in progress (ignored when nothing is recording). */
export function addFixes(fixes: readonly Fix[]) {
  if (state.status !== 'recording' || !fixes.length) return;
  const points = [...state.points];
  let distanceM = state.distanceM;
  for (const f of fixes) {
    if (f.accuracy != null && f.accuracy > MAX_ACCURACY) continue;
    if (f.t < state.startedAt - 5000) continue;
    const p = { lat: f.lat, lng: f.lng, t: f.t };
    const last = points[points.length - 1];
    if (last) {
      const d = haversine(last, p);
      if (d < MIN_STEP) continue;
      if (p.t > last.t && d / ((p.t - last.t) / 1000) > MAX_SPEED) continue;
      distanceM += d;
    }
    points.push(p);
  }
  if (points.length !== state.points.length) set({ ...state, points, distanceM });
}
