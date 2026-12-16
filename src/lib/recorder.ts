import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { addFixes, type Fix } from '@/lib/recording';

/**
 * Native GPS for activity recording. Background updates (screen off, app in the background) need a development or
 * store build: Expo Go has no background location, so it falls back to foreground updates. The task must be defined at
 * module load (src/app/_layout.tsx imports this file), because a background launch mounts no screens.
 * The web version is recorder.web.ts.
 */
const GPS_TASK = 'embody-activity-gps';

const toFix = (l: Location.LocationObject): Fix => ({
  lat: l.coords.latitude,
  lng: l.coords.longitude,
  t: l.timestamp,
  accuracy: l.coords.accuracy,
});

try {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(GPS_TASK, async ({ data, error }) => {
    if (error) {
      console.warn('Background GPS error', error.message);
      return;
    }
    if (data?.locations) addFixes(data.locations.map(toFix));
  });
} catch (e) {
  console.warn('Background GPS is unavailable in this build', e);
}

let watcher: Location.LocationSubscription | null = null;

export type TrackResult = { ok: true; background: boolean } | { ok: false; reason: 'denied' | 'unsupported' };

/** Starts location updates; background when asked for, available and allowed ("Always"), else while the app is open. */
export async function startTracking(wantBackground: boolean): Promise<TrackResult> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return { ok: false, reason: 'denied' };
  await stopTracking();
  if (wantBackground) {
    try {
      if (await TaskManager.isAvailableAsync()) {
        const bg = await Location.requestBackgroundPermissionsAsync();
        if (bg.granted) {
          await Location.startLocationUpdatesAsync(GPS_TASK, {
            accuracy: Location.Accuracy.BestForNavigation,
            distanceInterval: 5,
            timeInterval: 2000,
            activityType: Location.ActivityType.Fitness,
            pausesUpdatesAutomatically: false,
            showsBackgroundLocationIndicator: true,
            foregroundService: {
              notificationTitle: 'Recording your activity',
              notificationBody: 'Embody is tracking your route. Open the app to finish.',
            },
          });
          return { ok: true, background: true };
        }
      }
    } catch (e) {
      console.warn('Background GPS didn’t start; recording while the app is open', e);
    }
  }
  watcher = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 5, timeInterval: 2000 },
    (l) => addFixes([toFix(l)]),
    (reason) => console.warn('GPS error', reason),
  );
  return { ok: true, background: false };
}

export async function stopTracking() {
  watcher?.remove();
  watcher = null;
  try {
    if (await Location.hasStartedLocationUpdatesAsync(GPS_TASK)) await Location.stopLocationUpdatesAsync(GPS_TASK);
  } catch (e) {
    console.warn('Couldn’t stop background GPS', e);
  }
}

/** Background recording is possible in this build (not on web or in Expo Go). */
export const backgroundCapable = Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
