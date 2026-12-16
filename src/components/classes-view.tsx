import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AccessChips } from '@/components/paywall';
import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Chips, Empty, ErrorText, Field, Loading, Notice, Segmented, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { PREMIUM_REFUSAL, useAccess } from '@/lib/access';
import { useAuth } from '@/lib/auth';
import { formatInZone, isHttpUrl, isoToZoned, openResource, zonedToIso, zoneLabel } from '@/lib/materials';
import { supabase } from '@/lib/supabase';
import type { ClassBooking, ClassSession, OrgPerson } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const REFUSED: Record<string, string> = {
  full: 'That class is full.',
  started: 'That class has already started.',
  canceled: 'That class was canceled.',
  not_found: 'That class is no longer on the schedule.',
  not_client: 'Only clients can book classes.',
  premium_required: 'Booking this class is part of Premium. Ask your coach to unlock it.',
};

/** Upcoming classes: the team schedules and sees who booked; clients book and cancel (RPCs). */
export function ClassesView() {
  const { role, org } = useAuth();
  const team = role === 'owner' || role === 'staff';
  const tz = org?.timezone ?? 'UTC';
  const { access } = useAccess();
  const [editing, setEditing] = useState<ClassSession | 'new' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(async () => {
    const now = Date.now();
    // Classes still running count as upcoming; the longest is 10 h.
    const since = new Date(now - 10 * 3600_000).toISOString();
    const classes = must(
      await supabase.from('classes').select('*, booked_count').gte('starts_at', since).order('starts_at'),
    ) as ClassSession[];
    const ids = classes.map((c) => c.id);
    const bookings = ids.length
      ? (must(await supabase.from('class_bookings').select('*').in('class_id', ids)) as ClassBooking[])
      : [];
    const people = team ? (must(await supabase.from('org_people').select('*')) as OrgPerson[]) : [];
    return {
      now,
      classes: classes.filter((c) => new Date(c.starts_at).getTime() + c.duration_min * 60_000 > now),
      bookings,
      people,
    };
  }, [team]);

  async function call(fn: 'book_class' | 'cancel_booking', id: string) {
    setBusy(id);
    setNote(null);
    const { data: res, error: e } = await supabase.rpc(fn, { p_class: id });
    setBusy(null);
    if (e) {
      console.error(`[classes] ${fn} failed`, id, e);
      return setNote(e.message);
    }
    if (!res.ok) setNote(REFUSED[res.reason] ?? `Couldn't do that (${res.reason}).`);
    await reload();
  }

  if (loading && !data) return <Loading />;
  const sheet = (
    <Sheet visible={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Schedule a class' : 'Edit class'}>
      {editing ? (
        <ClassForm
          session={editing === 'new' ? null : editing}
          onDone={() => {
            setEditing(null);
            reload();
          }}
        />
      ) : null}
    </Sheet>
  );
  const classes = data?.classes ?? [];
  const now = data?.now ?? 0;

  return (
    <>
      {sheet}
      <ThemedText type="small" themeColor="textSecondary">
        {team ? 'Classes and webinars your clients can book.' : 'Book a place in a class or webinar.'} Times in{' '}
        {zoneLabel(new Date(now).toISOString(), tz)}.
      </ThemedText>
      {team ? <Button title="Schedule a class" icon="calendar-plus" onPress={() => setEditing('new')} /> : null}
      <ErrorText>{error}</ErrorText>
      <Notice tone="warning">{note}</Notice>
      {!classes.length ? <Empty icon="calendar">No upcoming classes.</Empty> : null}
      {classes.map((c) => {
        const booked = c.booked_count ?? 0;
        // A client's bookings are only their own (RLS).
        const mine = !team && !!data?.bookings.some((b) => b.class_id === c.id);
        const started = new Date(c.starts_at).getTime() <= now;
        const attendees = (data?.bookings ?? []).filter((b) => b.class_id === c.id);
        return (
          <Card key={c.id}>
            <View style={styles.row}>
              <ThemedText type="smallBold" style={styles.flex}>
                {c.title}
              </ThemedText>
              {c.canceled_at ? (
                <Badge label="Canceled" tone="danger" />
              ) : mine ? (
                <Badge label="Booked" tone="success" />
              ) : booked >= c.capacity ? (
                <Badge label="Full" tone="warning" />
              ) : c.access === 'premium' && (team ? org?.paywall : !access.classes) ? (
                <Badge label="Premium" tone="info" />
              ) : null}
            </View>
            <ThemedText type="small">
              {formatInZone(c.starts_at, tz)} · {c.duration_min} min
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {c.online_url ? 'Online' : c.location}
              {' · '}
              {team ? `${booked} of ${c.capacity} booked` : `${Math.max(c.capacity - booked, 0)} of ${c.capacity} places left`}
            </ThemedText>
            {c.description ? (
              <ThemedText type="small" themeColor="textSecondary">
                {c.description}
              </ThemedText>
            ) : null}
            {team ? (
              <Button
                title={open === c.id ? 'Hide attendees' : `Attendees (${attendees.length})`}
                icon="users"
                variant="secondary"
                onPress={() => setOpen(open === c.id ? null : c.id)}
              />
            ) : null}
            {team && open === c.id ? (
              <>
                {attendees.length ? (
                  attendees.map((b) => {
                    const p = data?.people.find((x) => x.id === b.user_id);
                    return (
                      <ThemedText key={b.id} type="small">
                        {p?.full_name || p?.email || 'Former client'}
                      </ThemedText>
                    );
                  })
                ) : (
                  <ThemedText type="small" themeColor="textSecondary">
                    No bookings yet.
                  </ThemedText>
                )}
                <Button title="Edit" icon="pencil" variant="secondary" onPress={() => setEditing(c)} />
              </>
            ) : null}
            {!team && !c.canceled_at ? (
              mine ? (
                <>
                  {c.online_url ? (
                    <Button title="Join link" icon="video" onPress={() => openResource({ kind: 'link', url: c.online_url, file_path: null })} />
                  ) : null}
                  {started ? null : (
                    <Button
                      title="Cancel booking"
                      variant="secondary"
                      onPress={() => call('cancel_booking', c.id)}
                      busy={busy === c.id}
                    />
                  )}
                </>
              ) : started || booked >= c.capacity ? null : c.access === 'premium' && !access.classes ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {PREMIUM_REFUSAL}
                </ThemedText>
              ) : (
                <Button title="Book" icon="calendar-check" onPress={() => call('book_class', c.id)} busy={busy === c.id} />
              )
            ) : null}
          </Card>
        );
      })}
    </>
  );
}

const DURATIONS = [30, 45, 60, 90].map((n) => ({ value: n, label: `${n} min` }));
type Where = 'online' | 'place';
const WHERE: readonly { value: Where; label: string }[] = [
  { value: 'online', label: 'Online' },
  { value: 'place', label: 'In person' },
];

function ClassForm({ session, onDone }: { session: ClassSession | null; onDone: () => void }) {
  const { org } = useAuth();
  const tz = org?.timezone ?? 'UTC';
  const start = session ? isoToZoned(session.starts_at, tz) : { date: '', time: '18:00' };
  const [title, setTitle] = useState(session?.title ?? '');
  const [description, setDescription] = useState(session?.description ?? '');
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const [duration, setDuration] = useState(session?.duration_min ?? 60);
  const [capacity, setCapacity] = useState(String(session?.capacity ?? 20));
  const [where, setWhere] = useState<Where>(session?.location && !session.online_url ? 'place' : 'online');
  const [url, setUrl] = useState(session?.online_url ?? '');
  const [location, setLocation] = useState(session?.location ?? '');
  const [classAccess, setClassAccess] = useState(session?.access ?? 'premium');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const startsAt = zonedToIso(date, time, tz);
  const cap = Number(capacity);
  const valid =
    title.trim().length >= 2 &&
    !!startsAt &&
    Number.isInteger(cap) &&
    cap >= 1 &&
    cap <= 1000 &&
    (where === 'online' ? isHttpUrl(url) : location.trim().length >= 2);

  async function run(label: string, fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    setErr(null);
    const { error } = await fn();
    if (error) {
      console.error(`[classes] ${label} failed`, session?.id, error);
      setErr(error.message);
      return setBusy(false);
    }
    onDone();
  }

  const fields = {
    title: title.trim(),
    description: description.trim() || null,
    starts_at: startsAt,
    duration_min: duration,
    capacity: cap,
    online_url: where === 'online' ? url.trim() : null,
    location: where === 'place' ? location.trim() : null,
    access: classAccess,
  };

  return (
    <>
      <ThemedText type="subtitle">{session ? 'Edit class' : 'Schedule a class'}</ThemedText>
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={120} placeholder="Cycle-syncing webinar" />
      <Field label="Description" value={description} onChangeText={setDescription} maxLength={1000} multiline hint="Optional" />
      <View style={styles.row}>
        <View style={styles.flex}>
          <Field label="Date" value={date} onChangeText={setDate} placeholder="2026-12-20" hint="YYYY-MM-DD" />
        </View>
        <View style={styles.flex}>
          <Field label="Start" value={time} onChangeText={setTime} placeholder="18:00" hint={`24 h, ${tz}`} />
        </View>
      </View>
      <ThemedText type="smallBold">Length</ThemedText>
      <Chips options={DURATIONS} value={duration} onChange={setDuration} />
      <Field label="Places" value={capacity} onChangeText={setCapacity} keyboardType="number-pad" maxLength={4} />
      <AccessChips value={classAccess} onChange={setClassAccess} />
      <Segmented options={WHERE} value={where} onChange={setWhere} />
      {where === 'online' ? (
        <Field label="Meeting link" value={url} onChangeText={setUrl} autoCapitalize="none" keyboardType="url" placeholder="https://…" />
      ) : (
        <Field label="Location" value={location} onChangeText={setLocation} maxLength={200} />
      )}
      <ErrorText>{err}</ErrorText>
      <Button
        title="Save"
        icon="check"
        disabled={!valid}
        busy={busy}
        onPress={() =>
          run('save', () =>
            session ? supabase.from('classes').update(fields).eq('id', session.id) : supabase.from('classes').insert(fields),
          )
        }
      />
      <Button title="Back" variant="secondary" onPress={onDone} disabled={busy} />
      {session ? (
        <Button
          title={session.canceled_at ? 'Restore class' : 'Cancel class'}
          variant="secondary"
          disabled={busy}
          onPress={() =>
            run('cancel', () =>
              supabase
                .from('classes')
                .update({ canceled_at: session.canceled_at ? null : new Date().toISOString() })
                .eq('id', session.id),
            )
          }
        />
      ) : null}
      {session ? (
        <Button
          title="Delete"
          icon="trash-2"
          variant="danger"
          disabled={busy}
          onPress={() => run('delete', () => supabase.from('classes').delete().eq('id', session.id))}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
