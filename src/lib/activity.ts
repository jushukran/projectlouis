import type { Units } from '@/lib/monitoring';
import type { ActivityType } from '@/lib/types';

// Option values mirror the CHECK lists in supabase/migrations/*_activities.sql.

export const ACTIVITY_TYPES: readonly { value: ActivityType; label: string; distance: boolean }[] = [
  { value: 'run', label: 'Run', distance: true },
  { value: 'walk', label: 'Walk', distance: true },
  { value: 'hike', label: 'Hike', distance: true },
  { value: 'ride', label: 'Ride', distance: true },
  { value: 'swim', label: 'Swim', distance: true },
  { value: 'yoga', label: 'Yoga', distance: false },
  { value: 'strength', label: 'Strength', distance: false },
  { value: 'other', label: 'Other', distance: false },
];

export const GPS_TYPES = ACTIVITY_TYPES.filter((t) => ['run', 'walk', 'hike', 'ride'].includes(t.value));

export function typeLabel(t: ActivityType) {
  return ACTIVITY_TYPES.find((o) => o.value === t)?.label ?? t;
}

export const ACTIVITY_REFUSAL: Record<string, string> = {
  not_client: 'Only clients log activities.',
  not_found: 'That activity is gone.',
  invalid: 'Check the details and try again.',
};

export const FIELD_PROBLEM: Record<string, string> = {
  started_at: 'The start must be within the last year, and the activity can’t end in the future.',
  duration: 'Duration must be between 1 minute and 24 hours.',
  distance: 'That distance doesn’t fit the duration.',
  note: 'The note is too long (300 characters at most).',
  route: 'The recorded route couldn’t be saved.',
};

const M_PER_MI = 1609.344;

export function formatDistance(m: number | null, units: Units) {
  if (m == null) return '';
  return units === 'imperial' ? `${(m / M_PER_MI).toFixed(2)} mi` : `${(m / 1000).toFixed(2)} km`;
}

/** Display distance (km or mi) → metres. */
export function distanceToM(v: number, units: Units) {
  return Math.round(units === 'imperial' ? v * M_PER_MI : v * 1000);
}

export function formatDuration(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

/** Pace per km/mi for foot activities, speed for rides. */
export function paceLabel(type: ActivityType, distanceM: number | null, durationS: number, units: Units) {
  if (!distanceM || distanceM < 50) return '';
  const unitM = units === 'imperial' ? M_PER_MI : 1000;
  const unit = units === 'imperial' ? 'mi' : 'km';
  if (type === 'ride') return `${((distanceM / unitM) / (durationS / 3600)).toFixed(1)} ${unit}/h`;
  const per = durationS / (distanceM / unitM);
  return `${formatDuration(Math.round(per))} /${unit}`;
}

export type Point = { lat: number; lng: number; t: number };

/** Great-circle distance in metres. */
export function haversine(a: Point, b: Point) {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Google encoded polyline, precision 5 (the server accepts only its characters, ? to ~). */
export function encodePolyline(points: readonly { lat: number; lng: number }[]) {
  let out = '';
  let pLat = 0;
  let pLng = 0;
  const enc = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    while (n >= 0x20) {
      out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    out += String.fromCharCode(n + 63);
  };
  for (const p of points) {
    const lat = Math.round(p.lat * 1e5);
    const lng = Math.round(p.lng * 1e5);
    enc(lat - pLat);
    enc(lng - pLng);
    pLat = lat;
    pLng = lng;
  }
  return out;
}

export function decodePolyline(s: string) {
  const out: { lat: number; lng: number }[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const dec = () => {
    let shift = 0;
    let result = 0;
    let b;
    do {
      b = s.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && i < s.length);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < s.length) {
    lat += dec();
    lng += dec();
    out.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return out;
}

/** Every nth point so the encoded route stays well under the server's 200 000-character limit. */
export function thin<T>(points: readonly T[], max = 8000) {
  if (points.length <= max) return [...points];
  const step = Math.ceil(points.length / max);
  return points.filter((_, i) => i % step === 0 || i === points.length - 1);
}
