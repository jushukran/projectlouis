import type { Move } from '@/lib/moves';

/**
 * Browser side only (the web app, and the web view that draws the move in the phone app).
 * Keeps the files of the moves used most recently on the device, so what is in someone's program opens at once, also
 * when a gym's signal drops; moves they stopped using make room. Where the Cache API is missing, files simply load.
 */
const KEEP = 40;
const PREFIX = 'moves-';
const RECENT = 'moves-recent';

export type MoveFiles = Pick<Move, 'id' | 'rig' | 'kit'>;
type Source = { base: string; version: string };

const filesOf = ({ id, rig, kit }: MoveFiles) => [
  `clips/${id}-female.pack`,
  'skins/female.jpg',
  `rigs/${rig}.pack`,
  ...kit.map((k) => `equipment/${k}.pack`),
];

async function open(version: string) {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(PREFIX + version);
  } catch {
    return null; // private window or blocked storage
  }
}

/** A loader for the player: from the device, or downloaded and kept. */
export function cachedLoad(version: string) {
  return async (url: string, signal?: AbortSignal) => {
    const cache = await open(version);
    const kept = await cache?.match(url);
    if (kept) return kept;
    const res = await fetch(url, { signal });
    // Not awaited: a full disk must not hold up the picture.
    if (res.ok) cache?.put(url, res.clone()).catch(() => {});
    return res;
  };
}

function readRecent(): MoveFiles[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Marks moves as in use, and drops the files that only moves beyond the last `KEEP` need. */
export async function markUsed({ base, version }: Source, moves: readonly MoveFiles[]) {
  const ids = new Set(moves.map((m) => m.id));
  const recent = [...moves.map(({ id, rig, kit }) => ({ id, rig, kit })), ...readRecent().filter((m) => !ids.has(m.id))].slice(0, KEEP);
  try {
    localStorage.setItem(RECENT, JSON.stringify(recent));
  } catch {
    return;
  }
  const cache = await open(version);
  if (!cache) return;
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== PREFIX + version) await caches.delete(name);
  const keep = new Set(recent.flatMap(filesOf).map((f) => new URL(`${base}/${f}`, location.href).href));
  for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
}

/** Downloads a workout's moves ahead of time, one after another; skipped when the phone is set to save data. */
export async function prefetch(source: Source, moves: readonly MoveFiles[]) {
  const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData || !(await open(source.version))) return;
  await markUsed(source, moves);
  const load = cachedLoad(source.version);
  for (const f of new Set(moves.flatMap(filesOf))) await load(`${source.base}/${f}`);
}
