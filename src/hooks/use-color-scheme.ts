import { useColorScheme as useSystemScheme } from 'react-native';

import { useSchemePref } from '@/lib/appearance';

/** 'light' | 'dark' after the user's in-app choice (Account menu → Appearance); otherwise the system setting. */
export function useColorScheme() {
  const system = useSystemScheme();
  const pref = useSchemePref();
  return pref === 'system' ? system : pref;
}
