import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { ContentAccess, EntitlementFeature, LockedItem, MyAccess, PaidFeature } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

// Feature and access values mirror the CHECK lists in supabase/migrations/*_freemium.sql.

export const FEATURES: readonly { value: PaidFeature; label: string; pitch: string }[] = [
  { value: 'programs', label: 'Training programs', pitch: 'Your personal plan, workouts and set logging' },
  { value: 'guidance', label: 'Phase guidance', pitch: 'Nutrition, training and self-care for every phase' },
  { value: 'library', label: 'Full library', pitch: 'Every guide, recipe and webinar recording' },
  { value: 'classes', label: 'Class booking', pitch: 'Book live classes and webinars' },
  { value: 'coaching', label: 'Coaching', pitch: 'Weekly check-ins and messages with your coach' },
];

export const FEATURE_LABEL: Record<EntitlementFeature, string> = {
  premium: 'Premium (everything)',
  ...(Object.fromEntries(FEATURES.map((f) => [f.value, f.label])) as Record<PaidFeature, string>),
};

export const ACCESS_OPTIONS: readonly { value: ContentAccess; label: string }[] = [
  { value: 'free', label: 'Free' },
  { value: 'premium', label: 'Premium' },
];

/** Comp lengths in days; 0 = no end (sent as null). */
export const COMP_LENGTHS: readonly { value: number; label: string }[] = [
  { value: 30, label: '1 month' },
  { value: 90, label: '3 months' },
  { value: 365, label: '1 year' },
  { value: 0, label: 'No end' },
];

export const PREMIUM_REFUSAL = 'This is part of Premium. Ask your coach to unlock it.';

const ALL_OPEN: MyAccess = { paywall: false, programs: true, guidance: true, library: true, classes: true, coaching: true };

/** The caller's features (my_access) and, for a client behind the paywall, what they could unlock. */
export function useAccess() {
  const { org, role } = useAuth();
  const gated = !!org?.paywall && role === 'customer';
  const { data, reload } = useLoad(async () => {
    if (!gated) return { access: ALL_OPEN, locked: [] as LockedItem[] };
    const [access, locked] = await Promise.all([supabase.rpc('my_access'), supabase.rpc('locked_content')]);
    return { access: must(access) as MyAccess, locked: (must(locked) ?? []) as LockedItem[] };
  }, [org?.id, gated]);
  return { access: data?.access ?? ALL_OPEN, locked: data?.locked ?? [], reload };
}
