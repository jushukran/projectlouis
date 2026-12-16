/**
 * Brand tokens. Change `Brand` and the two palettes for a new app (pull colours from the client's site or logo);
 * a business's own colours are laid over these after sign-in (src/lib/brand.ts, contrast-checked).
 * `primary` fills buttons (onPrimary text on it); `tint` is accent text/icons on the page background, so in dark
 * mode it is lighter than `primary`. The `*Soft` colours are badge/notice backgrounds.
 * `glass*` are translucent fills over the static background blobs (Screen): `glass` cards/chips, `glassStrong` inputs
 * and the tab bar (opaque enough to read without blur, so Android and low-end devices need none), `glassEdge` the
 * light rim, `glassHighlight` the inner top highlight.
 */

import '@/global.css';

import { Platform } from 'react-native';

// Her palette ("Amazon": rainforest green, fuchsia, leopard, ocean blue). Contrast-checked to WCAG AA.
export const Brand = {
  name: 'Embody',
  tagline: 'Train in sync with your cycle',
  ink: '#0E2A22', // forest green: headers, hero
  deep: '#0A1915',
  primary: '#A61E5E', // fuchsia: buttons, selection
  light: '#F08DBB', // fuchsia on dark backgrounds
  accent: '#C99A55', // leopard gold
  ocean: '#1C5C80', // ocean blue: info badges
} as const;

export const Colors = {
  light: {
    text: '#14241F',
    textSecondary: '#5A6862',
    background: '#F7F2EA',
    surface: '#FFFFFF',
    raised: '#FFFFFF',
    backgroundElement: '#EDE5D8',
    backgroundSelected: '#E2D8C7',
    border: '#E3DACB',
    primary: Brand.primary,
    primaryDeep: '#6E1240',
    onPrimary: '#FFFFFF',
    tint: Brand.primary,
    tintSoft: '#F6E1EA',
    onTint: '#FFFFFF',
    accent: Brand.accent,
    accentDeep: '#93683A',
    onAccent: Brand.deep,
    info: Brand.ocean,
    infoSoft: '#DDEBF3',
    header: Brand.ink,
    onHeader: '#FFFFFF',
    danger: '#C0392B',
    dangerSoft: '#FBE6E3',
    success: '#2A6E4C',
    successSoft: '#DFF0E6',
    warning: '#9A5A00',
    warningSoft: '#FCEFD6',
    shadow: 'rgba(14, 42, 34, 0.08)',
    glass: 'rgba(255, 255, 255, 0.62)',
    glassPressed: 'rgba(255, 255, 255, 0.42)',
    glassStrong: 'rgba(255, 251, 246, 0.86)',
    glassEdge: 'rgba(255, 255, 255, 0.85)',
    glassHighlight: 'rgba(255, 255, 255, 0.9)',
    glassTrack: 'rgba(237, 229, 216, 0.6)',
  },
  dark: {
    text: '#ECE6DA',
    textSecondary: '#A0ADA7',
    background: '#0A1915',
    surface: '#10241E',
    raised: '#1D3A31',
    backgroundElement: '#152E26',
    backgroundSelected: '#1C3A30',
    border: '#1F3B32',
    primary: '#C02A70',
    primaryDeep: '#7A1747',
    onPrimary: '#FFFFFF',
    tint: Brand.light,
    tintSoft: '#3A1428',
    onTint: '#2A0716',
    accent: Brand.accent,
    accentDeep: '#8A6233',
    onAccent: Brand.deep,
    info: '#7CC3E8',
    infoSoft: '#0F2C3A',
    header: '#081511',
    onHeader: '#FFFFFF',
    danger: '#FF7A75',
    dangerSoft: '#3B1820',
    success: '#5DD39E',
    successSoft: '#0E3A2A',
    warning: '#FFB84D',
    warningSoft: '#3A2A0C',
    shadow: 'rgba(0, 0, 0, 0)',
    glass: 'rgba(20, 46, 38, 0.58)',
    glassPressed: 'rgba(29, 58, 49, 0.7)',
    glassStrong: 'rgba(14, 33, 27, 0.88)',
    glassEdge: 'rgba(255, 255, 255, 0.10)',
    glassHighlight: 'rgba(255, 255, 255, 0.08)',
    glassTrack: 'rgba(21, 46, 38, 0.6)',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', serif: 'ui-serif', rounded: 'ui-rounded', mono: 'ui-monospace' },
  default: { sans: 'normal', serif: 'serif', rounded: 'normal', mono: 'monospace' },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = { half: 2, one: 4, two: 8, three: 16, four: 24, five: 32, six: 64 } as const;

export const Radius = { sm: 12, md: 16, lg: 24, pill: 999 } as const;

export const MaxContentWidth = 800;
