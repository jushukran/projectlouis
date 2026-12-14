import { Redirect } from 'expo-router';

import { useAuth } from '@/lib/auth';

export default function Index() {
  const { session, role, memberships } = useAuth();
  if (!session) return <Redirect href="/sign-in" />;
  // Signed up to start a business and not part of one yet: set it up first.
  if (session.user.user_metadata?.intent === 'business' && memberships.every((m) => m.role === 'pending')) {
    return <Redirect href="/new-business" />;
  }
  if (role === 'owner' || role === 'staff' || role === 'customer') return <Redirect href="/home" />;
  return <Redirect href="/welcome" />;
}
