import { addFixes } from '@/lib/recording';

/**
 * Web version of recorder.ts: the browser's geolocation, only while the page is open and visible. Called straight from
 * a button tap, so the browser can prompt (a page that was denied can't prompt again).
 */
let watchId: number | null = null;

export type TrackResult = { ok: true; background: boolean } | { ok: false; reason: 'denied' | 'unsupported' };

export async function startTracking(_wantBackground: boolean): Promise<TrackResult> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return { ok: false, reason: 'unsupported' };
  await stopTracking();
  return new Promise((resolve) => {
    let settled = false;
    watchId = navigator.geolocation.watchPosition(
      (p) => {
        if (!settled) {
          settled = true;
          resolve({ ok: true, background: false });
        }
        addFixes([{ lat: p.coords.latitude, lng: p.coords.longitude, t: p.timestamp, accuracy: p.coords.accuracy }]);
      },
      (e) => {
        console.warn('GPS error', e.code, e.message);
        if (!settled && e.code === e.PERMISSION_DENIED) {
          settled = true;
          if (watchId != null) navigator.geolocation.clearWatch(watchId);
          watchId = null;
          resolve({ ok: false, reason: 'denied' });
        }
      },
      { enableHighAccuracy: true, maximumAge: 2000 },
    );
    // No fix yet is fine (indoors, warming up): recording starts and points arrive later.
    setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ ok: true, background: false });
      }
    }, 4000);
  });
}

export async function stopTracking() {
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
}

export const backgroundCapable = false;
