import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Theme } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { accountHeaderRight } from '@/components/account-button';
import { detailScreenOptions } from '@/components/header-home';
import { ThemedText } from '@/components/themed-text';
import { Brand, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useStackOptions } from '@/hooks/use-stack-options';
import { AuthProvider, useActiveOrg, useAuth } from '@/lib/auth';
import { brandPalette } from '@/lib/brand';
// Defines the background GPS task at module load (a background launch mounts no screens).
import '@/lib/recorder';
import { supabaseConfigured } from '@/lib/supabase';
import type { Organization } from '@/lib/types';

SplashScreen.preventAutoHideAsync();

// Web only: the display font (--font-display in global.css). CSS @import is dropped by the bundler.
if (typeof document !== 'undefined' && !document.getElementById('font-display')) {
  const link = document.createElement('link');
  link.id = 'font-display';
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,600;0,700;1,600&display=swap';
  document.head.appendChild(link);
}

function navigationTheme(dark: boolean, org: Organization | null): Theme {
  const base = dark ? DarkTheme : DefaultTheme;
  const c = brandPalette(dark, org);
  return {
    ...base,
    colors: { ...base.colors, primary: c.tint, background: c.background, card: c.header, text: c.onHeader, border: c.border },
  };
}

export default function RootLayout() {
  return supabaseConfigured ? (
    <AuthProvider>
      <BrandedNavigation>
        <RootNavigator />
      </BrandedNavigation>
    </AuthProvider>
  ) : (
    <BrandedNavigation>
      <SetupNeeded />
    </BrandedNavigation>
  );
}

/** Header and navigation colours follow the active business's brand (defaults before sign-in). */
function BrandedNavigation({ children }: { children: React.ReactNode }) {
  const colorScheme = useColorScheme();
  const org = useActiveOrg();
  return <ThemeProvider value={navigationTheme(colorScheme === 'dark', org)}>{children}</ThemeProvider>;
}

// Guards here only decide which screens render. Data access is enforced by row-level security in the
// database; never rely on these guards to hide data.
function RootNavigator() {
  const { session, role, org, loading } = useAuth();
  const stackOptions = useStackOptions();

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync();
  }, [loading]);

  if (loading) return null;

  const hasAccess = !!session && (role === 'owner' || role === 'staff' || role === 'customer');

  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      {/* Public page for a business: /join/<slug>. */}
      <Stack.Screen name="join/[slug]" options={{ title: 'Join', ...detailScreenOptions }} />
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="new-business" options={{ title: 'Start a business', ...detailScreenOptions }} />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !hasAccess}>
        <Stack.Screen name="welcome" options={{ title: Brand.name, headerRight: accountHeaderRight }} />
      </Stack.Protected>
      <Stack.Protected guard={hasAccess}>
        <Stack.Screen name="home" options={{ title: org?.name ?? Brand.name, headerRight: accountHeaderRight }} />
        <Stack.Screen name="client/[id]" options={{ title: 'Client', ...detailScreenOptions }} />
        <Stack.Screen name="program/[id]" options={{ title: 'Program', ...detailScreenOptions }} />
        <Stack.Screen name="workout/[id]" options={{ title: 'Workout', ...detailScreenOptions }} />
        <Stack.Screen name="move/[id]" options={{ title: 'The move', ...detailScreenOptions }} />
        <Stack.Screen name="quiz" options={{ title: 'Spot the mistake', ...detailScreenOptions }} />
      </Stack.Protected>
      <Stack.Protected guard={hasAccess && role !== 'customer'}>
        <Stack.Screen name="moves" options={{ title: '3D library', ...detailScreenOptions }} />
      </Stack.Protected>
    </Stack>
  );
}

function SetupNeeded() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);
  return (
    <View style={styles.setup}>
      <ThemedText type="subtitle">Connect Supabase</ThemedText>
      <ThemedText>
        Copy .env.example to .env, fill in EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY, then restart the dev
        server.
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  setup: { flex: 1, justifyContent: 'center', padding: Spacing.four, gap: Spacing.three },
});
