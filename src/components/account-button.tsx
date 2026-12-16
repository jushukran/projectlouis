import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { InviteCards, useMyInvites } from '@/components/invites';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, ErrorText, Icon, Segmented, type Tone } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { setSchemePref, useSchemePref, type SchemePref } from '@/lib/appearance';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { ROLE_LABEL } from '@/lib/format';
import type { MemberRole } from '@/lib/types';

/** What deleting means; mirrors delete_my_account (account-deletion migration). Adjust when your app keeps records. */
const APPEARANCE: readonly { value: SchemePref; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const DELETE_EFFECT =
  'Your login, name and email are deleted and you leave every business you belong to. Records a business must keep stay with that business.';

const ROLE_TONE: Record<MemberRole, Tone> = {
  owner: 'info',
  staff: 'success',
  customer: 'neutral',
  pending: 'warning',
};

function initials(name: string) {
  const parts = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

/** Header pill that always shows who is signed in and as what, with sign-out behind it. */
export function AccountButton() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { profile, session, signOut, org, role: roleKey, memberships, switchOrg } = useAuth();
  const schemePref = useSchemePref();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const otherOrgs = memberships.filter((m) => m.org_id !== org?.id);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { invites, reload: reloadInvites } = useMyInvites();
  const isOwnerAnywhere = memberships.some((m) => m.role === 'owner');

  const email = profile?.email ?? session?.user.email ?? '';
  const name = profile?.full_name?.trim() || email;
  const role = roleKey
    ? { label: ROLE_LABEL[roleKey], tone: ROLE_TONE[roleKey] }
    : { label: 'No business yet', tone: 'warning' as Tone };

  function close() {
    setOpen(false);
    setConfirming(false);
    setDeleteError(null);
    setSwitchError(null);
  }

  async function switchTo(orgId: string) {
    setSwitching(orgId);
    setSwitchError(null);
    try {
      await switchOrg(orgId);
      close();
      // Every screen's data belongs to the previous org; start over from the new role's home.
      router.replace('/');
    } catch (e) {
      setSwitchError(e instanceof Error ? e.message : String(e));
    } finally {
      setSwitching(null);
    }
  }

  async function deleteAccount() {
    setDeleting(true);
    setDeleteError(null);
    const { error } = await supabase.rpc('delete_my_account');
    if (error) {
      console.error('[account] delete_my_account failed', error);
      setDeleteError(error.message);
      setDeleting(false);
      return;
    }
    // The server already revoked every session, so only clear this device's copy.
    const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
    if (signOutError) console.error('[account] local sign-out after deletion failed', signOutError);
    setDeleting(false);
    close();
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Signed in as ${name}, ${role.label}. Account menu`}
        onPress={() => {
          setOpen(true);
          reloadInvites();
        }}
        style={({ pressed }) => [styles.pill, { opacity: pressed ? 0.8 : 1 }]}>
        <View style={[styles.avatar, { backgroundColor: theme.accent }]}>
          <Text style={[styles.avatarText, { color: theme.onAccent }]}>{initials(name)}</Text>
        </View>
        <Text style={[styles.pillText, { color: theme.onHeader }]}>{role.label}</Text>
        {invites.length > 0 ? (
          <View
            accessibilityLabel={`${invites.length} invite${invites.length === 1 ? '' : 's'} waiting`}
            style={[styles.dot, { backgroundColor: theme.danger }]}
          />
        ) : null}
        <Icon name="chevron-down" size={16} color={theme.onHeader} />
      </Pressable>

      <Modal transparent visible={open} animationType="fade" onRequestClose={close}>
        <Pressable accessibilityLabel="Close account menu" style={styles.overlay} onPress={close}>
          <Pressable
            onPress={() => {}}
            style={[
              styles.sheet,
              {
                top: insets.top + 56,
                backgroundColor: theme.surface,
                borderColor: theme.border,
                boxShadow: `0 12px 32px rgba(15, 26, 43, 0.25)`,
              },
            ]}>
            <View style={styles.who}>
              <View style={[styles.avatarLarge, { backgroundColor: theme.accent }]}>
                <Text style={[styles.avatarLargeText, { color: theme.onAccent }]}>{initials(name)}</Text>
              </View>
              <View style={styles.flex}>
                <ThemedText type="smallBold" numberOfLines={1} style={styles.name}>
                  {name}
                </ThemedText>
                {name !== email ? (
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    {email}
                  </ThemedText>
                ) : null}
              </View>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              Signed in as
            </ThemedText>
            <Badge label={role.label} tone={role.tone} />
            {org ? (
              <ThemedText type="small" numberOfLines={1}>
                at {org.name}
              </ThemedText>
            ) : null}
            {otherOrgs.length > 0 && !confirming ? (
              <>
                <ThemedText type="small" themeColor="textSecondary">
                  Switch business
                </ThemedText>
                {otherOrgs.map((m) => (
                  <Button
                    key={m.org_id}
                    title={`${m.organization.name} · ${ROLE_LABEL[m.role]}`}
                    icon="repeat"
                    variant="secondary"
                    busy={switching === m.org_id}
                    disabled={switching !== null}
                    onPress={() => switchTo(m.org_id)}
                  />
                ))}
                <ErrorText>{switchError}</ErrorText>
              </>
            ) : null}
            {!confirming ? (
              <>
                <ThemedText type="small" themeColor="textSecondary">
                  Appearance
                </ThemedText>
                <Segmented options={APPEARANCE} value={schemePref} onChange={setSchemePref} />
              </>
            ) : null}
            {invites.length > 0 && !confirming ? <InviteCards invites={invites} onAccepted={close} /> : null}
            {confirming && !isOwnerAnywhere ? (
              <>
                <ThemedText type="smallBold" style={styles.name}>
                  Delete your account?
                </ThemedText>
                <ThemedText type="small">{DELETE_EFFECT}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  This can&apos;t be undone.
                </ThemedText>
                <ErrorText>{deleteError}</ErrorText>
                <Button title="Delete my account" icon="trash-2" variant="danger" busy={deleting} onPress={deleteAccount} />
                <Button title="Keep my account" variant="secondary" disabled={deleting} onPress={() => setConfirming(false)} />
              </>
            ) : (
              <>
                <Button
                  title="Start a business"
                  icon="plus"
                  variant="secondary"
                  onPress={() => {
                    close();
                    router.push('/new-business');
                  }}
                />
                <Button
                  title="Sign out"
                  icon="log-out"
                  variant="secondary"
                  busy={busy}
                  onPress={async () => {
                    setBusy(true);
                    await signOut();
                    setBusy(false);
                    close();
                  }}
                />
                {isOwnerAnywhere ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    Business owners can&apos;t delete their account from the app. Make someone else the owner first.
                  </ThemedText>
                ) : (
                  <Pressable accessibilityRole="button" onPress={() => setConfirming(true)} style={styles.deleteLink}>
                    <ThemedText type="small" style={{ color: theme.danger }}>
                      Delete my account
                    </ThemedText>
                  </Pressable>
                )}
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

export const accountHeaderRight = () => <AccountButton />;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 4,
    paddingRight: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    marginRight: Spacing.two,
  },
  avatar: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 11, fontWeight: 800 },
  pillText: { fontSize: 13, fontWeight: 700 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  overlay: { flex: 1, backgroundColor: 'rgba(15, 26, 43, 0.35)' },
  sheet: {
    position: 'absolute',
    right: 12,
    width: 300,
    maxWidth: '92%',
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: 10,
  },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarLarge: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatarLargeText: { fontSize: 16, fontWeight: 800 },
  name: { fontSize: 16, lineHeight: 22 },
  deleteLink: { alignSelf: 'center', paddingVertical: 4 },
});
