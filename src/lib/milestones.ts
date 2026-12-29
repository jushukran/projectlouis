import { useCallback, useState } from 'react';

import { supabase } from '@/lib/supabase';
import type { Animal, ClientAvatar, ClientMilestone, MilestoneKind } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

// Animals and kinds mirror the CHECK lists in supabase/migrations/20261225000000_milestones.sql; the thresholds live there.

export const ANIMALS: readonly { value: Animal; label: string; line: string }[] = [
  { value: 'cheetah', label: 'Cheetah', line: 'Fast and focused' },
  { value: 'lioness', label: 'Lioness', line: 'Bold and strong' },
  { value: 'elephant', label: 'Elephant', line: 'Steady power' },
  { value: 'wolf', label: 'Wolf', line: 'Built to last' },
  { value: 'turtle', label: 'Turtle', line: 'Slow and sure' },
  { value: 'dolphin', label: 'Dolphin', line: 'Playful and light' },
  { value: 'owl', label: 'Owl', line: 'Calm and wise' },
  { value: 'hare', label: 'Hare', line: 'Quick and springy' },
];

/**
 * Smallest first; when several are reached at once the last one gets the party. They cheer effort and showing up, never
 * weight or size, and the animal facts are true: keep both when adding one.
 */
export const MILESTONES: readonly { kind: MilestoneKind; animal: Animal; tag: string; title: string; line: string }[] = [
  { kind: 'workouts_1', animal: 'hare', tag: 'First workout', title: 'Off you hop!', line: 'Your first workout is done. The first jump is the biggest one.' },
  { kind: 'swim_1', animal: 'dolphin', tag: 'First swim', title: 'Made for the water', line: 'Your first swim is in the log. A dolphin would be proud to share your lane.' },
  { kind: 'check_ins_4', animal: 'owl', tag: '4 check-ins', title: 'Wise move', line: 'Four weekly check-ins. Your coach can plan better because you keep them in the loop.' },
  { kind: 'lift_1000', animal: 'lioness', tag: '1,000 kg lifted', title: 'You lifted a pride!', line: '1,000 kg in total since you started. That’s about eight lionesses.' },
  { kind: 'run_mile', animal: 'cheetah', tag: 'First mile', title: 'You outran a cheetah!', line: 'A cheetah tires after about a third of a mile. You ran a whole one.' },
  { kind: 'workouts_10', animal: 'turtle', tag: '10 workouts', title: 'Slow and sure wins it', line: 'Ten workouts finished. Showing up is the hard part, and you keep doing it.' },
  { kind: 'goal_1', animal: 'lioness', tag: 'Goal reached', title: 'Top of the pride', line: 'You reached a goal you set. Go on, roar a little.' },
  { kind: 'run_5k', animal: 'hare', tag: '5 km run', title: 'You outlasted a hare!', line: 'Hares are built for short sprints. You kept going for 5 km.' },
  { kind: 'lift_5000', animal: 'elephant', tag: '5,000 kg lifted', title: 'You lifted an elephant!', line: '5,000 kg in total since you started. That’s about what a big elephant weighs.' },
  { kind: 'workouts_25', animal: 'wolf', tag: '25 workouts', title: 'One of the pack', line: 'Twenty-five workouts finished. Wolves get far by keeping at it, and so do you.' },
  { kind: 'foot_marathon', animal: 'wolf', tag: 'A marathon on foot', title: 'You went a wolf’s distance', line: '42 km on foot, all your runs, walks and hikes together. A wolf can cover that in a day.' },
  { kind: 'lift_25000', animal: 'elephant', tag: '25,000 kg lifted', title: 'You lifted the herd!', line: '25,000 kg in total since you started. That’s about five big elephants.' },
  { kind: 'workouts_50', animal: 'lioness', tag: '50 workouts', title: 'Hear you roar', line: 'Fifty workouts finished. That’s no phase, that’s who you are now.' },
];

export type AnimalState = {
  /** False until loaded, and while the database doesn't have the feature (its migration is applied by hand): show nothing. */
  available: boolean;
  animal: Animal | null;
  earned: readonly MilestoneKind[];
  reload: () => Promise<void>;
};

const NONE = { available: false, animal: null, earned: [] as MilestoneKind[] };

/** A client's animal and milestones: their own, or for the team (RLS: the clients they see). */
export function useAnimal(userId: string | undefined): AnimalState {
  const { data, reload } = useLoad(async () => {
    if (!userId) return NONE;
    const [avatar, milestones] = await Promise.all([
      supabase.from('client_avatars').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('milestones').select('*').eq('user_id', userId),
    ]);
    if (avatar.error || milestones.error) {
      // An extra: never in the way of the screen it is on.
      console.warn('[milestones] not available', (avatar.error ?? milestones.error)?.message);
      return NONE;
    }
    return {
      available: true,
      animal: (avatar.data as ClientAvatar | null)?.animal ?? null,
      earned: (milestones.data as ClientMilestone[]).map((m) => m.kind),
    };
  }, [userId]);
  return { ...(data ?? NONE), reload };
}

/** Every client's animal, for the team's list. */
export function useClientAnimals() {
  const { data } = useLoad(async () => {
    const { data: rows, error } = await supabase.from('client_avatars').select('user_id, animal');
    if (error) console.warn('[milestones] not available', error.message);
    return (rows ?? []) as Pick<ClientAvatar, 'user_id' | 'animal'>[];
  }, []);
  return new Map((data ?? []).map((a) => [a.user_id, a.animal]));
}

export async function pickAnimal(animal: Animal) {
  const res = must(await supabase.rpc('set_avatar', { p_animal: animal })) as { ok: boolean; reason?: string };
  if (!res.ok) throw new Error(res.reason === 'not_client' ? 'Only clients pick an animal.' : 'Couldn’t save your animal.');
}

/** Asks the server what is new. It counts the records itself, so asking often is harmless. */
export async function claimMilestones() {
  const res = must(await supabase.rpc('claim_milestones')) as { ok: boolean; new?: MilestoneKind[] };
  const fresh = new Set(res.new ?? []);
  return MILESTONES.filter((m) => fresh.has(m.kind));
}

const listeners = new Set<() => void>();

/** Call after saving something that can reach a milestone while the home screen stays open (a run, a goal, a check-in). */
export function progressMade() {
  listeners.forEach((l) => l());
}

export function onProgress(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** What to celebrate right now, one party at a time. */
export function useParty() {
  const [party, setParty] = useState<{ kind: MilestoneKind; more: number } | null>(null);
  const celebrate = useCallback((fresh: Awaited<ReturnType<typeof claimMilestones>>) => {
    const best = fresh.at(-1);
    if (best) setParty({ kind: best.kind, more: fresh.length - 1 });
  }, []);
  return { party, celebrate, end: () => setParty(null) };
}
