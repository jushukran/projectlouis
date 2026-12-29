import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import type { Equipment, Exercise, Measure, Muscle } from '@/lib/types';

/** One 3D move of the catalogue scripts/import-moves.mjs writes. `rig` and `kit` are the files it needs. */
export type Move = {
  id: string;
  name: string;
  /** As in the clip, hardest working first; `share` is 0–1. */
  muscles: { name: string; share: number }[];
  mistakes: { id: string; region: string; label: string }[];
  groups: Muscle[];
  equipment: Equipment[];
  measure: Measure;
  rig: string;
  kit: string[];
};
export type MoveLibrary = { base: string; version: string; list: Move[]; byName: Map<string, Move> };

const PUBLIC_SITE = 'https://jushukran.github.io';

/** The moves are served beside the web app (deploy-web.yml); phone builds load them from there. */
function movesUrl() {
  if (process.env.EXPO_PUBLIC_MOVES_URL) return process.env.EXPO_PUBLIC_MOVES_URL.replace(/\/$/, '');
  const path = (Constants.expoConfig?.experiments?.baseUrl as string | undefined) ?? '';
  if (Platform.OS !== 'web') return `${PUBLIC_SITE}${path}/moves3d`;
  // The dev server has no sub-path; the preview build (<base>/preview) shares the app's copy.
  return __DEV__ ? '/moves3d' : `${path.replace(/\/preview$/, '')}/moves3d`;
}

const key = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/s\b/g, '');

/** Our starter exercises (seed_exercises) that go by another name in the 3D catalogue. */
const ALIASES: Record<string, string> = {
  'Back squat': 'barbell-squat',
  'Goblet squat': 'dumbbell-goblet-squat',
  'Romanian deadlift': 'barbell-romanian-deadlift',
  Deadlift: 'barbell-deadlift',
  'Hip thrust': 'barbell-hip-thrust',
  'Step-up': 'bodyweight-step-up',
  'Leg press': 'machine-leg-press',
  'Leg curl': 'lying-leg-curl',
  'Calf raise': 'standing-calf-raise-machine',
  'Bench press': 'barbell-bench-press',
  'Overhead press': 'barbell-overhead-press',
  'Lateral raise': 'dumbbell-lateral-raise',
  'Seated cable row': 'machine-seated-cable-row',
  'One-arm dumbbell row': 'dumbbell-single-arm-row',
  'Biceps curl': 'dumbbell-curl',
  'Triceps pushdown': 'cable-bar-pushdown',
  Plank: 'front-plank-on-elbows',
  'Side plank': 'elbow-side-plank',
  'Farmer carry': 'dumbbell-farmer-carry',
  'Rowing machine': 'steady-state-rowing-machine',
  Bike: 'upright-stationary-bike',
  'Brisk walk or jog': 'long-run',
};

let library: Promise<MoveLibrary> | null = null;

function loadLibrary() {
  library ??= (async () => {
    const base = movesUrl();
    const res = await fetch(`${base}/catalog.json`);
    if (!res.ok) throw new Error(`moves: HTTP ${res.status}`);
    const { version, moves: list } = (await res.json()) as { version: string; moves: Move[] };
    const byName = new Map(list.map((m) => [key(m.name), m]));
    const byId = new Map(list.map((m) => [m.id, m]));
    for (const [name, id] of Object.entries(ALIASES)) {
      const move = byId.get(id);
      if (move) byName.set(key(name), move);
    }
    return { base, version, list, byName };
  })().catch((e) => {
    library = null; // offline now: the next screen tries again
    throw e;
  });
  return library;
}

/** The 3D catalogue: `library` is null until it is there, `failed` when it can't be loaded (3D is an extra: hide it). */
export function useMoves() {
  const [state, setState] = useState<{ library: MoveLibrary | null; failed: boolean }>({ library: null, failed: false });
  useEffect(() => {
    let on = true;
    loadLibrary().then(
      (l) => on && setState({ library: l, failed: false }),
      (e) => {
        console.warn('[moves] no 3D catalogue', e);
        if (on) setState({ library: null, failed: true });
      },
    );
    return () => {
      on = false;
    };
  }, []);
  return state;
}

/** The 3D move for one of our exercises, matched by name: the names the 3D library adds and the starter ones match. */
export function moveFor(lib: MoveLibrary | null, exercise: Pick<Exercise, 'name'>) {
  return lib?.byName.get(key(exercise.name)) ?? null;
}

export type Round = { move: Move; answer: string };
export const GOOD = 'good';

/** Quiz rounds: different moves, about one in four done right. `random` is 0–1, like Math.random. */
export function makeRounds(pool: readonly Move[], count: number, random: () => number = Math.random): Round[] {
  const left = pool.filter((m) => m.mistakes.length);
  const rounds: Round[] = [];
  while (rounds.length < count && left.length) {
    const [move] = left.splice(Math.floor(random() * left.length), 1);
    const answer = random() < 0.25 ? GOOD : move.mistakes[Math.floor(random() * move.mistakes.length)].id;
    rounds.push({ move, answer });
  }
  return rounds;
}

/** Something to practise with before a program has enough moves of its own. */
export function starterMoves(lib: MoveLibrary) {
  return [...new Set(Object.keys(ALIASES).map((name) => lib.byName.get(key(name))))].filter((m): m is Move => !!m);
}
