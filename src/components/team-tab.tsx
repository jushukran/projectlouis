import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Chips, Empty, ErrorText, Field, Heading, Loading, Notice, type Tone } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { formatDay, ROLE_LABEL } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { MemberRole, OrgInvite, OrgPerson } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const ROLE_TONE: Record<MemberRole, Tone> = { owner: 'info', staff: 'success', customer: 'neutral', pending: 'warning' };
const INVITE_ROLES = [
  { value: 'staff', label: 'Staff' },
  { value: 'customer', label: 'Customer' },
] as const;
const ASSIGNABLE = [
  { value: 'owner', label: 'Owner' },
  { value: 'staff', label: 'Staff' },
  { value: 'customer', label: 'Customer' },
] as const;

/**
 * People of the current business (org_people) and open invites. Only the owner changes roles, invites or removes
 * people; the server enforces that (set_member_role, create_invite, remove_member), this screen only hides buttons.
 */
export function TeamTab() {
  const { role, session } = useAuth();
  const isOwner = role === 'owner';
  const me = session?.user.id;
  const { data, error, loading, reload } = useLoad(async () => {
    const [people, invites] = await Promise.all([
      supabase.from('org_people').select('*').order('created_at'),
      isOwner
        ? supabase.from('org_invites').select('*').is('accepted_at', null).order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);
    return { people: must(people) as OrgPerson[], invites: must(invites) as OrgInvite[] };
  }, [isOwner]);

  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'staff' | 'customer'>('staff');
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  async function run(key: string, fn: () => PromiseLike<{ error: { message: string } | null }>, done?: string) {
    setBusy(key);
    setActionError(null);
    setNotice(null);
    const { error } = await fn();
    setBusy(null);
    if (error) {
      console.error(`[team] ${key} failed`, error);
      setActionError(error.message);
      return false;
    }
    if (done) setNotice(done);
    await reload();
    return true;
  }

  if (loading && !data) return <Loading />;

  return (
    <>
      <ErrorText>{error}</ErrorText>
      <ErrorText>{actionError}</ErrorText>
      <Notice tone="success">{notice}</Notice>

      {isOwner ? (
        <Card>
          <ThemedText type="smallBold">Invite someone</ThemedText>
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="name@example.com"
          />
          <Chips options={INVITE_ROLES} value={inviteRole} onChange={setInviteRole} />
          <Button
            title="Send invite"
            icon="user-plus"
            disabled={!email.includes('@')}
            busy={busy === 'invite'}
            onPress={async () => {
              const ok = await run(
                'invite',
                () => supabase.rpc('create_invite', { p_email: email.trim(), p_role: inviteRole }),
                `Invited ${email.trim()}. They join when they sign up (or accept in the app) with that email.`,
              );
              if (ok) setEmail('');
            }}
          />
        </Card>
      ) : null}

      <Heading>People</Heading>
      {data?.people.length ? (
        data.people.map((p) => (
          <Card key={p.id}>
            <View style={styles.row}>
              <View style={styles.flex}>
                <ThemedText type="smallBold">{p.full_name || p.email}</ThemedText>
                {p.full_name ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    {p.email}
                  </ThemedText>
                ) : null}
              </View>
              <Badge label={ROLE_LABEL[p.role]} tone={ROLE_TONE[p.role]} />
            </View>
            {isOwner && p.id !== me ? (
              editing === p.id ? (
                <>
                  <Chips
                    options={ASSIGNABLE}
                    value={p.role === 'pending' ? null : p.role}
                    onChange={(r) =>
                      run('role', () => supabase.rpc('set_member_role', { p_user: p.id, p_role: r })).then(
                        (ok) => ok && setEditing(null),
                      )
                    }
                  />
                  <Button
                    title="Remove from business"
                    icon="user-minus"
                    variant="danger"
                    busy={busy === `remove-${p.id}`}
                    onPress={() =>
                      run(`remove-${p.id}`, () => supabase.rpc('remove_member', { p_user: p.id }), 'Removed.')
                    }
                  />
                  <Button title="Done" variant="secondary" onPress={() => setEditing(null)} />
                </>
              ) : (
                <Button
                  title={p.role === 'pending' ? 'Give access' : 'Change role'}
                  icon="user-cog"
                  variant="secondary"
                  onPress={() => setEditing(p.id)}
                />
              )
            ) : null}
          </Card>
        ))
      ) : (
        <Empty icon="users">No one here yet.</Empty>
      )}

      {isOwner && data?.invites.length ? (
        <>
          <Heading>Open invites</Heading>
          {data.invites.map((i) => (
            <Card key={i.id}>
              <ThemedText type="smallBold">{i.email}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {ROLE_LABEL[i.role]} · expires {formatDay(i.expires_at)}
              </ThemedText>
              <Button
                title="Cancel invite"
                variant="secondary"
                busy={busy === `revoke-${i.id}`}
                onPress={() => run(`revoke-${i.id}`, () => supabase.rpc('revoke_invite', { p_invite: i.id }))}
              />
            </Card>
          ))}
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
