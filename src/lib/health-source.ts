import type { HealthReader } from '@/lib/health';

/** Web (and any platform without a health store): no reader. iOS and Android use health-source.ios/.android.ts. */
export const reader: HealthReader | null = null;
