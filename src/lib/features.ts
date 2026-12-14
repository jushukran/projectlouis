/**
 * Build-time feature flags (EXPO_PUBLIC_* values are inlined when the bundle is built; restart `expo start`
 * after changing .env). The database has its own switch for subscriptions (platform_settings); this flag only
 * decides whether the app shows the subscription UI.
 */
export const Features = {
  subscriptions: process.env.EXPO_PUBLIC_SUBSCRIPTIONS === 'on',
} as const;
