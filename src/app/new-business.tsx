import { router } from 'expo-router';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Banner, Button, Card, ErrorText, Field, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { SLUG, slugify } from '@/lib/format';
import { deviceTimeZone, joinLink } from '@/lib/org';
import { supabase } from '@/lib/supabase';

/** Any signed-in user can start a business (create_organization: one per hour); they become its owner. */
export default function NewBusiness() {
  const { refreshProfile } = useAuth();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [timezone, setTimezone] = useState(deviceTimeZone);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const link = slugEdited ? slug : slugify(name);
  const valid = name.trim().length >= 2 && SLUG.test(link) && !!timezone.trim();

  async function create() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('create_organization', {
      p_name: name.trim(),
      p_slug: link,
      p_timezone: timezone.trim(),
    });
    if (error) {
      console.error('[new-business] create_organization failed', error);
      setError(error.message);
      setBusy(false);
      return;
    }
    await refreshProfile();
    setBusy(false);
    router.replace('/');
  }

  return (
    <Screen>
      <Banner art="muse-shop" title="Start your business" line="Name it now, make it yours later." />
      <ThemedText>You become the owner. Your other businesses stay in the account menu.</ThemedText>
      <Card>
        <Field label="Business name" value={name} onChangeText={setName} placeholder="e.g. Sparkle Co" />
        <Field
          label="Public link"
          value={link}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={(v) => {
            setSlugEdited(true);
            setSlug(v.toLowerCase());
          }}
          hint={SLUG.test(link) ? `People join at ${joinLink(link)}` : 'Lowercase letters, digits and dashes (at least 2).'}
        />
        <Field
          label="Time zone"
          value={timezone}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={setTimezone}
          hint="e.g. America/Toronto. You can change it in Settings."
        />
      </Card>
      <ErrorText>{error}</ErrorText>
      <Button title="Create business" icon="plus" disabled={!valid} busy={busy} onPress={create} />
    </Screen>
  );
}
