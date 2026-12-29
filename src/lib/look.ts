import { BASE, HAIR, JEWELS, TOPS, type Shape } from '@/components/portrait-shapes';

/** What a client picked for each part, by name (client_avatars.look; the server checks only the form). */
export type LookPart = 'skin' | 'hair' | 'hair_color' | 'lips' | 'top' | 'top_color' | 'jewels' | 'beard' | 'backdrop';
export type Look = Record<LookPart, string>;

type Hair = keyof typeof HAIR;
type Option<T extends string = string> = { value: T; label: string };
type Swatch = Option & { colors: readonly string[] };

// Adding an option needs no migration. Never rename or remove a value: saved looks hold it (an unknown one falls back
// to the first of its list).
export const SKINS: readonly Swatch[] = [
  { value: 'porcelain', label: 'Porcelain', colors: ['#f0c9a8', '#dfae88', '#cf9a74', '#b4514c'] },
  { value: 'honey', label: 'Honey', colors: ['#e2ae83', '#cc9367', '#b87e54', '#a63f42'] },
  { value: 'caramel', label: 'Caramel', colors: ['#d59c74', '#c4875f', '#b57a50', '#99303f'] },
  { value: 'chestnut', label: 'Chestnut', colors: ['#b0744b', '#995f3a', '#854f2e', '#8a2a38'] },
  { value: 'cocoa', label: 'Cocoa', colors: ['#875233', '#724226', '#5f351d', '#7a2231'] },
  { value: 'espresso', label: 'Espresso', colors: ['#5f3723', '#4e2b1a', '#3f2113', '#8c2f3c'] },
];
export const HAIR_COLORS: readonly Swatch[] = [
  { value: 'black', label: 'Black', colors: ['#1b1012', '#2f1d1f', '#472d2e'] },
  { value: 'brown', label: 'Dark brown', colors: ['#2b1712', '#44261b', '#623a28'] },
  { value: 'chocolate', label: 'Brown', colors: ['#4f2a1a', '#6d3e25', '#8c5633'] },
  { value: 'copper', label: 'Copper', colors: ['#6d2418', '#8f3722', '#b04f30'] },
  { value: 'blonde', label: 'Blonde', colors: ['#9a6a35', '#b98546', '#d3a463'] },
  { value: 'silver', label: 'Silver', colors: ['#8a8280', '#a8a09c', '#c4bdb8'] },
];
export const FABRICS: readonly Swatch[] = [
  { value: 'cream', label: 'Cream', colors: ['#f5ead9', '#e0cdb0'] },
  { value: 'wine', label: 'Wine', colors: ['#7a1c30', '#5c1226'] },
  { value: 'terra', label: 'Terracotta', colors: ['#b9573f', '#97412d'] },
  { value: 'gold', label: 'Gold', colors: ['#dfae56', '#c18f3b'] },
  { value: 'olive', label: 'Olive', colors: ['#66734f', '#4d593a'] },
  { value: 'slate', label: 'Slate', colors: ['#4f6679', '#3a4e5f'] },
  { value: 'ink', label: 'Black', colors: ['#2f171b', '#4a2a2c'] },
];
/** Three rings, outside in. */
export const BACKDROPS: readonly Swatch[] = [
  { value: 'sunset', label: 'Sunset', colors: ['#5c1226', '#b9573f', '#e0a06a'] },
  { value: 'night', label: 'Night', colors: ['#2a1215', '#5c1226', '#99303f'] },
  { value: 'sea', label: 'Sea', colors: ['#4f6679', '#7f97a3', '#e0a06a'] },
  { value: 'garden', label: 'Garden', colors: ['#4d593a', '#7d8a5f', '#e7b85c'] },
  { value: 'gold', label: 'Gold', colors: ['#c98a5a', '#e7b85c', '#f5ead9'] },
];
export const HAIRSTYLES: readonly Option<Hair>[] = [
  { value: 'curls', label: 'Curls' },
  { value: 'afro', label: 'Afro' },
  { value: 'braids', label: 'Braids' },
  { value: 'waves', label: 'Waves' },
  { value: 'long', label: 'Long' },
  { value: 'bob', label: 'Bob' },
  { value: 'bun', label: 'Bun' },
  { value: 'crop', label: 'Crop' },
  { value: 'twists', label: 'Twists' },
  { value: 'bald', label: 'Bald' },
  { value: 'wrap', label: 'Head wrap' },
  { value: 'hijab', label: 'Hijab' },
];
export const TOP_STYLES: readonly Option<keyof typeof TOPS>[] = [
  { value: 'slip', label: 'Slip' },
  { value: 'tank', label: 'Tank' },
  { value: 'wrap', label: 'Wrap' },
  { value: 'tee', label: 'Tee' },
  { value: 'hoodie', label: 'Hoodie' },
];
export const JEWEL_STYLES: readonly Option<keyof typeof JEWELS | 'none'>[] = [
  { value: 'none', label: 'None' },
  { value: 'studs', label: 'Studs' },
  { value: 'hoops', label: 'Hoops' },
  { value: 'flowers', label: 'Flowers' },
  { value: 'drops', label: 'Drops' },
];
export const LIPS: readonly Option[] = [
  { value: 'natural', label: 'Natural' },
  { value: 'colour', label: 'Lipstick' },
];
export const BEARDS: readonly Option[] = [
  { value: 'none', label: 'None' },
  { value: 'full', label: 'Beard' },
];

const look = (skin: string, hair: Hair, hair_color: string, top: string, top_color: string, jewels: string, backdrop: string, lips = 'colour', beard = 'none'): Look => ({
  skin, hair, hair_color, top, top_color, jewels, backdrop, lips, beard,
});
/** Ready-made starting points; the first is the Muse, who stands in until a client has made their own. */
export const READY_LOOKS: readonly Look[] = [
  look('caramel', 'curls', 'black', 'slip', 'cream', 'flowers', 'sunset'),
  look('cocoa', 'braids', 'black', 'tank', 'gold', 'hoops', 'night'),
  look('chestnut', 'crop', 'black', 'tee', 'cream', 'none', 'garden', 'natural', 'full'),
  look('porcelain', 'bob', 'copper', 'wrap', 'wine', 'drops', 'sea'),
  look('espresso', 'afro', 'black', 'wrap', 'terra', 'hoops', 'sunset'),
  look('caramel', 'hijab', 'wine', 'tee', 'cream', 'none', 'garden'),
  look('honey', 'twists', 'brown', 'hoodie', 'ink', 'none', 'sea', 'natural'),
  look('honey', 'waves', 'chocolate', 'slip', 'wine', 'studs', 'night'),
  look('porcelain', 'long', 'blonde', 'tee', 'slate', 'studs', 'sunset'),
];
export const MUSE_LOOK = READY_LOOKS[0];

const find = <T extends Option>(options: readonly T[], value: string) => options.find((o) => o.value === value) ?? options[0];
/** A head wrap and a hijab come in the fabric colours. */
export const isFabric = (hair: string) => hair === 'wrap' || hair === 'hijab';
export const hairColors = (hair: string) => (isFabric(hair) ? FABRICS.slice(1) : HAIR_COLORS);

export type Layer = { shapes: readonly Shape[]; tilt?: boolean };

/** The layers of a look from back to front, and the colours its shapes ask for. */
export function draw(l: Look): { layers: Layer[]; colors: Record<string, string>; rings: readonly string[] } {
  const skin = find(SKINS, l.skin).colors;
  const hair = find(HAIRSTYLES, l.hair).value;
  const h = find(hairColors(hair), l.hair_color).colors;
  const top = find(TOP_STYLES, l.top).value;
  const t = find(FABRICS, l.top_color).colors;
  const jewels = find(JEWEL_STYLES, l.jewels).value;
  const beard = l.beard === 'full';
  const natural = l.lips === 'natural';
  const covered = hair === 'hijab';
  const beardColor = isFabric(hair) ? HAIR_COLORS[0].colors[0] : h[0];
  const layers: Layer[] = [
    { shapes: HAIR[hair].back },
    { shapes: BASE.neck },
    { shapes: TOPS[top] },
    { shapes: BASE.face, tilt: true },
    ...(beard ? [{ shapes: BASE.beard.map((s) => ({ ...s, f: beardColor })), tilt: true }] : []),
    { shapes: BASE.mouth, tilt: true },
    { shapes: HAIR[hair].front, tilt: !covered },
    ...(jewels !== 'none' && !covered ? [{ shapes: JEWELS[jewels], tilt: true }] : []),
    ...(jewels !== 'none' && !covered && top !== 'tee' && top !== 'hoodie' ? [{ shapes: BASE.chain }] : []),
  ];
  return {
    layers,
    colors: {
      s0: skin[0], s1: skin[1], s2: skin[2], lip: natural ? skin[2] : skin[3], lipline: natural ? skin[1] : '#5c1226',
      h0: h[0], h1: h[1], h2: h[2] ?? h[1], t0: t[0], t1: t[1],
    },
    rings: find(BACKDROPS, l.backdrop).colors,
  };
}

const any = <T>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
/** Changes everything but the skin and the beard, which people pick to look like themselves. */
export function surprise(l: Look): Look {
  const hair = any(HAIRSTYLES.filter((h) => !isFabric(h.value) && h.value !== 'bald')).value;
  return {
    ...l,
    hair: isFabric(l.hair) ? l.hair : hair,
    hair_color: any(hairColors(l.hair)).value,
    top: any(TOP_STYLES).value,
    top_color: any(FABRICS).value,
    jewels: any(JEWEL_STYLES).value,
    backdrop: any(BACKDROPS).value,
  };
}
