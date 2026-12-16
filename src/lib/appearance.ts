import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Appearance, Platform } from 'react-native';

/** The user's light/dark choice on this device ('system' follows the phone or browser setting). */
export type SchemePref = 'system' | 'light' | 'dark';

const KEY = 'appearance';
let pref: SchemePref = 'system';
const listeners = new Set<() => void>();

function apply(next: SchemePref) {
  pref = next;
  // Native: also tells keyboards, alerts and other native views. RN-web has no override, so the hook does it there.
  if (Platform.OS !== 'web') Appearance.setColorScheme(next === 'system' ? 'unspecified' : next);
  listeners.forEach((l) => l());
}

AsyncStorage.getItem(KEY)
  .then((v) => {
    if (v === 'light' || v === 'dark') apply(v);
  })
  .catch((e) => console.warn('[appearance] load failed', e));

export function setSchemePref(next: SchemePref) {
  apply(next);
  AsyncStorage.setItem(KEY, next).catch((e) => console.warn('[appearance] save failed', e));
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

const get = () => pref;

export function useSchemePref() {
  return useSyncExternalStore(subscribe, get, get);
}
