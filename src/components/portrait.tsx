import { useId, type ReactNode } from 'react';
import Svg, { Circle, ClipPath, Defs, G, Path } from 'react-native-svg';

import { ANIMAL_ART, type Shape } from '@/components/portrait-shapes';
import { Brand } from '@/constants/theme';
import { draw, type Look } from '@/lib/look';
import type { MilestoneAnimal } from '@/lib/milestones';

/** A client's portrait in a round frame; `animal` puts that animal's pattern behind it. Decorative: put the name in text. */
export function Avatar({ look, size, animal }: { look: Look; size: number; animal?: MilestoneAnimal }) {
  // Clip ids are page-wide on the web, so each portrait needs its own.
  const id = useId().replace(/[^\w-]/g, '');
  const { layers, colors, rings } = draw(look);
  // Shadows and the frame are lost at list size; leaving them out keeps long lists light.
  const small = size < 60;
  return (
    <Svg width={size} height={size} viewBox="0 0 400 400" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <ClipPath id={`${id}o`}>
          <Circle cx={200} cy={200} r={195} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${id}o)`}>
        {animal ? (
          <Shapes id={`${id}a`} shapes={ANIMAL_ART[animal]} colors={colors} flat={small} />
        ) : (
          <>
            <Circle cx={200} cy={200} r={200} fill="#f1e4d2" />
            {rings.map((c, i) => (
              <Circle key={i} cx={200} cy={200} r={178 - i * 32} fill={c} />
            ))}
          </>
        )}
        <G transform="translate(32 14) scale(0.84)">
          {layers.map((l, i) => (
            <G key={i} transform={l.tilt ? 'rotate(-4 200 230)' : undefined}>
              <Shapes id={`${id}${i}`} shapes={l.shapes} colors={colors} flat={small} />
            </G>
          ))}
        </G>
      </G>
      <Circle cx={200} cy={200} r={195} fill="none" stroke={Brand.accent} strokeWidth={small ? 10 : 5} />
    </Svg>
  );
}

function Shapes({ id, shapes, colors, flat }: { id: string; shapes: readonly Shape[]; colors: Record<string, string>; flat: boolean }) {
  const color = (c?: string) => (c ? (colors[c] ?? c) : 'none');
  return shapes.map((s, i): ReactNode => {
    const path = (shadow?: boolean) => (
      <Path
        d={s.d}
        fill={shadow && s.f ? '#280a0a' : color(s.f)}
        stroke={shadow && s.s ? '#280a0a' : color(s.s)}
        strokeWidth={s.w ?? 0}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={shadow ? 1 : (s.o ?? 1)}
      />
    );
    // Native SVG has no blur: two faint copies below stand in for the soft shadow of a sheet of paper.
    const drawn = (
      <>
        {s.p && !flat ? (
          <>
            <G transform="translate(0 8)" opacity={0.07}>{path(true)}</G>
            <G transform="translate(0 4)" opacity={0.13}>{path(true)}</G>
          </>
        ) : null}
        {path()}
      </>
    );
    if (!s.c) return <G key={i}>{drawn}</G>;
    return (
      <G key={i}>
        <Defs>
          <ClipPath id={`${id}c${i}`}>
            <Path d={s.c} />
          </ClipPath>
        </Defs>
        <G clipPath={`url(#${id}c${i})`}>{drawn}</G>
      </G>
    );
  });
}
