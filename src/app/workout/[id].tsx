import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Celebrate } from '@/components/celebrate';
import { prefetch } from '@/components/move-cache';
import { ThemedText } from '@/components/themed-text';
import { Banner, Button, Card, Empty, ErrorText, Icon, Loading, Notice, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { moveFor, useMoves, type Move } from '@/lib/moves';
import { formatSeconds, formatTarget, PROGRAM_REFUSAL } from '@/lib/programs';
import { supabase } from '@/lib/supabase';
import type { Exercise, SetLog, Workout, WorkoutEntry, WorkoutSession } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

type Entry = WorkoutEntry & { exercises: Exercise };
type Refusal = { ok: false; reason: string; field?: string };
type Rpc = { ok: true; session_id?: string } | Refusal;

/**
 * A client does one workout of their program: Start (start_workout), tick each set (log_set: reps / seconds and kg),
 * Finish (finish_workout). Every write is an RPC with server stamps; an open session resumes where it was left.
 */
export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session: auth, role } = useAuth();
  const uid = auth?.user.id ?? '';
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const { library } = useMoves();
  const { data, error, loading, reload } = useLoad(async () => {
    const [workout, entries, open] = await Promise.all([
      supabase.from('workouts').select('*').eq('id', id).maybeSingle(),
      supabase.from('workout_exercises').select('*, exercises(*)').eq('workout_id', id).order('position'),
      supabase
        .from('workout_sessions')
        .select('*, set_logs(*)')
        .eq('workout_id', id)
        .eq('user_id', uid)
        .is('completed_at', null)
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    return {
      workout: must(workout) as Workout | null,
      entries: must(entries) as Entry[],
      open: must(open) as (WorkoutSession & { set_logs: SetLog[] }) | null,
    };
  }, [id, uid]);

  // On the web the workout's 3D moves are fetched ahead, so they open at once in a gym with poor signal. (The phone app
  // keeps them in the player's web view, out of reach from here: there a move is kept once it was opened.)
  const loadedEntries = data?.entries;
  useEffect(() => {
    if (Platform.OS !== 'web' || !library || !loadedEntries) return;
    const moves = loadedEntries.map((e) => moveFor(library, e.exercises)).filter((m): m is Move => !!m);
    prefetch(library, moves).catch((e) => console.warn('[workout] fetching the 3D moves ahead failed', e));
  }, [library, loadedEntries]);

  async function call(fn: 'start_workout' | 'finish_workout', args: Record<string, string>) {
    setBusy(true);
    setNote(null);
    const { data: res, error: e } = await supabase.rpc(fn, args);
    setBusy(false);
    if (e) {
      console.error(`[workout] ${fn} failed`, e);
      setNote(e.message);
      return null;
    }
    const r = res as Rpc;
    if (!r.ok) setNote(PROGRAM_REFUSAL[r.reason] ?? r.reason);
    return r.ok ? r : null;
  }

  if (loading && !data) return <Loading />;
  if (!data?.workout) {
    return (
      <Screen>
        <ErrorText>{error}</ErrorText>
        <Empty icon="search-x">Workout not found, or it is no longer in your program.</Empty>
      </Screen>
    );
  }
  const { workout, entries, open } = data;

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Banner art="muse-lift" title={workout.name} line={workout.notes}>
        {open ? <ThemedText type="small">In progress. Tick each set as you finish it.</ThemedText> : null}
      </Banner>
      {!open && role === 'customer' ? (
        <Button
          title="Start workout"
          icon="play"
          busy={busy}
          onPress={async () => (await call('start_workout', { p_workout: workout.id })) && reload()}
        />
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Notice tone="warning">{note}</Notice>
      {entries.map((e) => (
        <EntryCard key={e.id} entry={e} move={moveFor(library, e.exercises)} sessionId={open?.id ?? null} logs={open?.set_logs.filter((l) => l.workout_exercise_id === e.id) ?? []} />
      ))}
      {open ? (
        <Button
          title="Finish workout"
          icon="flag"
          variant="accent"
          busy={busy}
          onPress={async () => {
            if (await call('finish_workout', { p_session: open.id })) setFinished(true);
          }}
        />
      ) : null}
      <Celebrate
        visible={finished}
        title="Workout done!"
        line={`${workout.name} is in the bag. Go and get some water.`}
        onDone={() => {
          setFinished(false);
          if (router.canGoBack()) router.back();
          else router.replace('/');
        }}
      />
    </Screen>
  );
}

function EntryCard({ entry, move, sessionId, logs }: { entry: Entry; move: Move | null; sessionId: string | null; logs: SetLog[] }) {
  const ex = entry.exercises;
  const count = Math.min(20, Math.max(entry.sets, ...logs.map((l) => l.set_no)));
  const [extra, setExtra] = useState(0);
  return (
    <Card>
      <ThemedText type="smallBold">{ex.name}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {formatTarget(entry)}
      </ThemedText>
      {ex.cues ? <ThemedText type="small">{ex.cues}</ThemedText> : null}
      {entry.notes ? <ThemedText type="small">Coach: {entry.notes}</ThemedText> : null}
      {move ? (
        <Button title="See the move" icon="rotate-3d" variant="secondary" onPress={() => router.push({ pathname: '/move/[id]', params: { id: move.id } })} />
      ) : null}
      {ex.video_url ? (
        <Button title="Watch demo" icon="play" variant="secondary" onPress={() => Linking.openURL(ex.video_url!)} />
      ) : null}
      {sessionId ? (
        <>
          {Array.from({ length: Math.min(20, count + extra) }, (_, i) => (
            <SetRow
              key={i + 1}
              setNo={i + 1}
              sessionId={sessionId}
              entry={entry}
              log={logs.find((l) => l.set_no === i + 1) ?? null}
            />
          ))}
          {count + extra < 20 ? (
            <Button title="Add a set" icon="plus" variant="secondary" onPress={() => setExtra(extra + 1)} />
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

function SetRow({ setNo, sessionId, entry, log }: { setNo: number; sessionId: string; entry: Entry; log: SetLog | null }) {
  const theme = useTheme();
  const timed = entry.seconds != null;
  const [amount, setAmount] = useState(String((timed ? (log?.seconds ?? entry.seconds) : (log?.reps ?? entry.reps)) ?? ''));
  const [kg, setKg] = useState(log?.load_kg != null ? String(log.load_kg) : entry.load_kg != null ? String(entry.load_kg) : '');
  const [done, setDone] = useState(log?.done ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(nextDone: boolean) {
    const n = amount.trim() ? Math.round(Number(amount)) : null;
    const load = kg.trim() ? Math.round(Number(kg.replace(',', '.')) * 10) / 10 : null;
    if ((n != null && !Number.isFinite(n)) || (load != null && !Number.isFinite(load))) return setError('Numbers only.');
    setBusy(true);
    setError(null);
    const { data: res, error: e } = await supabase.rpc('log_set', {
      p_session: sessionId,
      p_entry: entry.id,
      p_set_no: setNo,
      p_reps: timed ? null : n,
      p_load_kg: load,
      p_seconds: timed ? n : null,
      p_done: nextDone,
    });
    setBusy(false);
    if (e) {
      console.error('[workout] log_set failed', e);
      return setError(e.message);
    }
    if (!res.ok) return setError(PROGRAM_REFUSAL[res.reason] ?? res.reason);
    setDone(nextDone);
  }

  const input = [styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }];
  return (
    <View>
      <View style={styles.set}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.setNo}>
          Set {setNo}
        </ThemedText>
        <TextInput
          accessibilityLabel={`Set ${setNo} ${timed ? 'seconds' : 'reps'}`}
          value={amount}
          onChangeText={setAmount}
          keyboardType="number-pad"
          maxLength={5}
          style={input}
        />
        <ThemedText type="small" themeColor="textSecondary">
          {timed ? 'sec' : 'reps'}
        </ThemedText>
        <TextInput
          accessibilityLabel={`Set ${setNo} load in kg`}
          value={kg}
          onChangeText={setKg}
          keyboardType="decimal-pad"
          placeholder="–"
          placeholderTextColor={theme.textSecondary}
          maxLength={6}
          style={input}
        />
        <ThemedText type="small" themeColor="textSecondary">
          kg
        </ThemedText>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`Set ${setNo} done`}
          accessibilityState={{ checked: done, busy }}
          aria-checked={done}
          disabled={busy}
          onPress={() => save(!done)}
          style={[
            styles.check,
            { borderColor: done ? theme.success : theme.border, backgroundColor: done ? theme.successSoft : theme.surface },
          ]}>
          <Icon name={done ? 'check' : 'circle'} size={18} color={done ? theme.success : theme.textSecondary} />
        </Pressable>
      </View>
      {timed && amount && Number(amount) >= 60 ? (
        <ThemedText type="small" themeColor="textSecondary">
          {formatSeconds(Number(amount))}
        </ThemedText>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  set: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  setNo: { width: 44 },
  input: { width: 64, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, fontSize: 16, textAlign: 'center' },
  check: { marginLeft: 'auto', width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
