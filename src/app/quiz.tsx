import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Celebrate } from '@/components/celebrate';
import { MoveStage } from '@/components/move-stage';
import { ThemedText } from '@/components/themed-text';
import { Button, Empty, Loading, Notice, Screen, Segmented } from '@/components/ui';
import { GOOD, makeRounds, moveFor, starterMoves, useMoves, type Move, type MoveLibrary } from '@/lib/moves';
import { supabase } from '@/lib/supabase';
import type { Exercise } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const ROUNDS = 5;

/** Watch a move, say what is wrong with it. Uses the moves of the client's own program (RLS), topped up if there are few. */
export default function QuizScreen() {
  const { library, failed } = useMoves();
  const { data, error } = useLoad(
    async () => must(await supabase.from('exercises').select('name').eq('archived', false)) as Pick<Exercise, 'name'>[],
    [],
  );
  if (failed) {
    return (
      <Screen>
        <Empty icon="search-x">The 3D moves can’t be loaded right now. Check your connection.</Empty>
      </Screen>
    );
  }
  if (!library || (!data && !error)) return <Loading />;
  const own = [...new Set((data ?? []).map((e) => moveFor(library, e)))].filter((m): m is Move => !!m);
  return <Quiz library={library} pool={own.length >= ROUNDS ? own : [...new Set([...own, ...starterMoves(library)])]} />;
}

function Quiz({ library, pool }: { library: MoveLibrary; pool: Move[] }) {
  // Drawn once: coming back to the screen reloads the exercises, and must not swap the question.
  const [rounds, setRounds] = useState(() => makeRounds(pool, ROUNDS));
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [hint, setHint] = useState(false);
  const [showRight, setShowRight] = useState(false);
  const [finished, setFinished] = useState(false);

  const { move, answer } = rounds[at];
  const mistake = move.mistakes.find((m) => m.id === answer) ?? null;
  const right = picked === answer;
  const last = at === rounds.length - 1;

  function pick(id: string) {
    setPicked(id);
    if (id === answer) setScore(score + 1);
  }
  function next() {
    if (last) return setFinished(true);
    setAt(at + 1);
    setPicked(null);
    setHint(false);
    setShowRight(false);
  }

  return (
    <Screen>
      <View>
        <ThemedText type="small" themeColor="textSecondary">
          Move {at + 1} of {rounds.length} · {score} right
        </ThemedText>
        <ThemedText type="subtitle">{move.name}</ThemedText>
      </View>
      <MoveStage
        library={library}
        move={move}
        form={showRight ? GOOD : answer}
        focus={picked ? mistake : null}
        speed={hint ? 0.4 : 1}
        label={`${move.name}. What do you see?`}
      />
      {picked ? (
        <>
          <Notice tone={right ? 'success' : 'warning'}>
            {`${right ? 'Good eye! ' : 'Not quite. '}${mistake ? `The mistake: ${mistake.label.toLowerCase()}.` : 'This one was done right.'}`}
          </Notice>
          {mistake ? (
            <Segmented
              options={[
                { value: 'wrong', label: 'The mistake' },
                { value: 'right', label: 'Done right' },
              ]}
              value={showRight ? 'right' : 'wrong'}
              onChange={(v) => setShowRight(v === 'right')}
            />
          ) : null}
          <Button title={last ? 'See my score' : 'Next move'} icon="arrow-right" onPress={next} />
        </>
      ) : (
        <>
          <ThemedText type="smallBold">What do you see?</ThemedText>
          {move.mistakes.map((m) => (
            <Button key={m.id} title={m.label} variant="secondary" onPress={() => pick(m.id)} />
          ))}
          <Button title="Looks right to me" icon="check" variant="secondary" onPress={() => pick(GOOD)} />
          <Button title={hint ? 'Full speed' : 'Slow it down'} icon={hint ? 'rabbit' : 'turtle'} variant="accent" onPress={() => setHint(!hint)} />
        </>
      )}
      <Celebrate
        visible={finished}
        title={`${score} out of ${rounds.length}`}
        line={score === rounds.length ? 'You caught every one. That eye will keep you safe.' : 'Every look trains your eye. Play again any time.'}
        onDone={() => {
          setFinished(false);
          if (router.canGoBack()) return router.back();
          setRounds(makeRounds(pool, ROUNDS));
          setAt(0);
          setScore(0);
          setPicked(null);
          setShowRight(false);
        }}
      />
    </Screen>
  );
}
