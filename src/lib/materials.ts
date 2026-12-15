import * as DocumentPicker from 'expo-document-picker';
import { Linking, Platform } from 'react-native';

import { readBytes } from '@/lib/read-bytes';
import { supabase } from '@/lib/supabase';
import type { Resource, ResourceAudience, ResourceMime, ResourceTopic } from '@/lib/types';

// Option values mirror the CHECK lists in supabase/migrations/*_materials_classes.sql.

export const RESOURCES_BUCKET = 'resources';
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export const RESOURCE_TOPICS: readonly { value: ResourceTopic; label: string }[] = [
  { value: 'nutrition', label: 'Nutrition' },
  { value: 'recipes', label: 'Recipes' },
  { value: 'training', label: 'Training' },
  { value: 'cycle', label: 'Cycle' },
  { value: 'mindset', label: 'Mindset' },
  { value: 'webinar', label: 'Webinar' },
];

export const AUDIENCES: readonly { value: ResourceAudience; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'all', label: 'All clients' },
  { value: 'selected', label: 'Selected clients' },
];

const MIMES: readonly ResourceMime[] = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

export type PickedFile = { name: string; mime: ResourceMime; size: number | null; uri: string };

/** Picks one PDF or image. Returns null if cancelled; throws a readable message for a refused file. */
export async function pickResourceFile(): Promise<PickedFile | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: [...MIMES], copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  const mime = (a.mimeType ?? '') as ResourceMime;
  if (!MIMES.includes(mime)) throw new Error('Choose a PDF or an image (PNG, JPEG or WebP).');
  if (a.size != null && a.size > MAX_FILE_BYTES) throw new Error('That file is over 20 MB.');
  // The object name is part of a path: keep it plain.
  const name = a.name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(-120) || 'file';
  return { name, mime, size: a.size ?? null, uri: a.uri };
}

/** Uploads a picked file to `<org>/<resource>/<name>` (storage policy: the team, for an existing resource row). */
export async function uploadResourceFile(path: string, file: PickedFile) {
  const bytes = await readBytes(file.uri);
  const { error } = await supabase.storage.from(RESOURCES_BUCKET).upload(path, bytes, { contentType: file.mime });
  if (error) throw new Error(error.message);
}

/** Opens a link, or a file through a short-lived signed URL (the bucket is private). */
/** Web: call straight from the tap, before any await, so the new tab isn't blocked as a popup. */
export async function openResource(r: Pick<Resource, 'kind' | 'url' | 'file_path'>) {
  const tab = Platform.OS === 'web' ? window.open('', '_blank') : null;
  try {
    let url = r.url;
    if (r.kind === 'file' && r.file_path) {
      const { data, error } = await supabase.storage.from(RESOURCES_BUCKET).createSignedUrl(r.file_path, 60 * 10);
      if (error || !data) throw new Error(error?.message ?? 'Could not open the file.');
      url = data.signedUrl;
    }
    if (!url) throw new Error('Nothing to open.');
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    } else {
      await Linking.openURL(url);
    }
  } catch (e) {
    tab?.close();
    throw e;
  }
}

export function isHttpUrl(s: string) {
  return /^https?:\/\/\S+$/.test(s.trim());
}

// ───────────────────────── Business time zone ─────────────────────────

function partsIn(ms: number, timeZone: string) {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(ms));
  const get = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute') };
}

/** "2026-12-20" + "18:30" on the wall clock of `timeZone` → ISO instant (DST-aware). Null if malformed. */
export function zonedToIso(date: string, time: string, timeZone: string): string | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const tm = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!dm || !tm || Number(tm[1]) > 23 || Number(tm[2]) > 59) return null;
  const wall = Date.UTC(+dm[1], +dm[2] - 1, +dm[3], +tm[1], +tm[2]);
  if (new Date(wall).getUTCDate() !== +dm[3]) return null;
  const offsetAt = (ms: number) => {
    const q = partsIn(ms, timeZone);
    return Date.UTC(q.y, q.m - 1, q.d, q.h, q.min) - ms;
  };
  let ms = wall - offsetAt(wall);
  ms = wall - offsetAt(ms);
  return new Date(ms).toISOString();
}

/** An instant as date + time fields on the business's wall clock (for editing). */
export function isoToZoned(iso: string, timeZone: string) {
  const q = partsIn(new Date(iso).getTime(), timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return { date: `${q.y}-${pad(q.m)}-${pad(q.d)}`, time: `${pad(q.h)}:${pad(q.min)}` };
}

/** "Sat 20 Dec, 6:30 pm" in the business's time zone. */
export function formatInZone(iso: string, timeZone: string) {
  return new Date(iso).toLocaleString(undefined, {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** Short zone label for the business, e.g. "GMT+1" or "EST". */
export function zoneLabel(iso: string, timeZone: string) {
  return (
    new Intl.DateTimeFormat(undefined, { timeZone, timeZoneName: 'short' })
      .formatToParts(new Date(iso))
      .find((p) => p.type === 'timeZoneName')?.value ?? timeZone
  );
}
