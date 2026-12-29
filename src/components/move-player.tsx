'use dom';

import type { DOMProps } from 'expo/dom';
import { useEffect, useRef, useState } from 'react';

import { cachedLoad, markUsed, type MoveFiles } from '@/components/move-cache';
import type { ExercisePlayer } from '@/vendor/talktofit';

type Props = {
  base: string;
  version: string;
  move: MoveFiles;
  label: string;
  /** How hard each muscle works, 0–1. */
  shares: number[];
  /** 0 = all muscles, 1 = the first of the move, … */
  muscle: number;
  /** "good" or a mistake's id. */
  form: string;
  /** The mistake to zoom to and mark; null plays the form unmarked. */
  focus: { id: string; region: string } | null;
  playing: boolean;
  speed: number;
  accent: string;
  height: number;
  onMuscle?: (muscle: number) => Promise<void>;
  onState: (state: 'ready' | 'failed') => Promise<void>;
  dom?: DOMProps;
};

/** The 3D figure. Runs in the browser, and in a web view inside the phone app (Expo DOM component). */
export default function MovePlayer({ base, version, move, label, shares, muscle, form, focus, playing, speed, accent, height, onMuscle, onState }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<ExercisePlayer | null>(null);
  const [made, setMade] = useState(false);
  const [ready, setReady] = useState<string | null>(null);
  const actions = useRef({ onMuscle, onState });
  useEffect(() => {
    actions.current = { onMuscle, onState };
  });

  useEffect(() => {
    let on = true;
    // Its own chunk: the 3D engine is big, and most visits never open a move.
    import('@/vendor/talktofit')
      .then((lib) => {
        if (!on || !canvas.current) return;
        player.current = new lib.ExercisePlayer(canvas.current, {
          data: base,
          loadFile: cachedLoad(version),
          onMuscle: (hit) => void actions.current.onMuscle?.(hit),
        });
        setMade(true);
      })
      .catch((e) => {
        console.warn('[move] no 3D here', e);
        if (on) void actions.current.onState('failed');
      });
    return () => {
      on = false;
      player.current?.dispose();
      player.current = null;
      setMade(false);
    };
  }, [base, version]);

  // The files decide what to load, not the identity of the props (they cross a JSON bridge in the phone app).
  const wanted = JSON.stringify({ base, version, move, shares });
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const w = JSON.parse(wanted) as Pick<Props, 'base' | 'version' | 'move' | 'shares'>;
    p.load(w.move.id, 'female', w.shares).then(
      (shown) => {
        if (!shown) return;
        setReady(wanted);
        void actions.current.onState('ready');
        void markUsed(w, [w.move]).catch((e) => console.warn('[move] tidying the cache failed', e));
      },
      (e) => {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        console.warn('[move] loading failed', e);
        void actions.current.onState('failed');
      },
    );
  }, [made, wanted]);

  const loaded = ready === wanted;
  const focusId = focus?.id;
  const region = focus?.region;
  useEffect(() => {
    if (!loaded) return;
    if (focusId && region) player.current?.compare({ id: focusId, region }, form !== 'good');
    else player.current?.form(form);
  }, [loaded, form, focusId, region]);
  useEffect(() => {
    if (loaded) player.current?.select(muscle);
  }, [loaded, muscle]);
  useEffect(() => player.current?.setColors(accent, null), [made, accent]);
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    p.speed = speed;
    if (playing) p.play();
    else p.pause();
  }, [made, playing, speed]);

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={label}
      style={{ display: 'block', width: '100%', height, touchAction: 'none', cursor: 'grab', opacity: loaded ? 1 : 0, transition: 'opacity 200ms' }}
    />
  );
}
