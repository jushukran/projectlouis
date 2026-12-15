/**
 * Build-time feature flags (EXPO_PUBLIC_* values are inlined when the bundle is built; restart `expo start`
 * after changing .env). The database has its own switch for subscriptions (platform_settings); this flag only
 * decides whether the app shows the subscription UI.
 */
export const Features = {
  subscriptions: process.env.EXPO_PUBLIC_SUBSCRIPTIONS === 'on',
  /**
   * Standalone app: the one business this build belongs to (its public-link slug). Sign-ups join it (as clients
   * when it has open sign-up) and "Start a business" is hidden. Unset = the multi-business starter behaviour.
   */
  homeOrg: process.env.EXPO_PUBLIC_HOME_ORG?.trim().toLowerCase() || null,
} as const;
