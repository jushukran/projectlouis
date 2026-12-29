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

// Her palette (cut paper: wine, terracotta, clay, cream, gold). Contrast-checked to WCAG AA; the illustrations use the
// same colours (scripts/draw-art.py).
export const Brand = {
  name: 'Embody',
  tagline: 'Train in sync with your cycle',
  ink: '#2A1215', // deep wine-brown: headers, hero
  deep: '#170C0C',
  primary: '#96382F', // terracotta: buttons, selection
  light: '#EDBB8B', // clay on dark backgrounds
  accent: '#DFAE56', // gold
  ocean: '#4F6679', // slate: info badges
} as const;

export const Colors = {
  light: {
    text: '#2A1518',
    textSecondary: '#6E5852',
    background: '#F6EEE2',
    surface: '#FFFFFF',
    raised: '#FFFFFF',
    backgroundElement: '#EDE1D0',
    backgroundSelected: '#E4D3BD',
    border: '#E3D3BE',
    primary: Brand.primary,
    primaryDeep: '#6B2320',
    onPrimary: '#FFFFFF',
    tint: Brand.primary,
    tintSoft: '#F3DDCF',
    onTint: '#FFFFFF',
    accent: Brand.accent,
    accentDeep: '#93683A',
    onAccent: Brand.deep,
    info: Brand.ocean,
    infoSoft: '#E1E6EA',
    header: Brand.ink,
    onHeader: '#FFFFFF',
    danger: '#B3261E',
    dangerSoft: '#FBE6E3',
    success: '#4C6240',
    successSoft: '#E5EBDB',
    warning: '#8A5200',
    warningSoft: '#FCEFD6',
    shadow: 'rgba(42, 18, 21, 0.10)',
    glass: 'rgba(255, 255, 255, 0.62)',
    glassPressed: 'rgba(255, 255, 255, 0.42)',
    glassStrong: 'rgba(255, 251, 246, 0.86)',
    glassEdge: 'rgba(255, 255, 255, 0.85)',
    glassHighlight: 'rgba(255, 255, 255, 0.9)',
    glassTrack: 'rgba(237, 225, 208, 0.6)',
  },
  dark: {
    text: '#F3E7DA',
    textSecondary: '#BBA49A',
    background: '#170C0C',
    surface: '#241314',
    raised: '#3A2122',
    backgroundElement: '#2E1A1A',
    backgroundSelected: '#422726',
    border: '#432A29',
    primary: '#A8443A',
    primaryDeep: '#6B2320',
    onPrimary: '#FFFFFF',
    tint: Brand.light,
    tintSoft: '#432019',
    onTint: '#2A1215',
    accent: Brand.accent,
    accentDeep: '#8A6233',
    onAccent: Brand.deep,
    info: '#A9BCC6',
    infoSoft: '#26313A',
    header: '#120909',
    onHeader: '#FFFFFF',
    danger: '#FF7A75',
    dangerSoft: '#3B1820',
    success: '#A9BE8C',
    successSoft: '#28321F',
    warning: '#FFB84D',
    warningSoft: '#3A2A0C',
    shadow: 'rgba(0, 0, 0, 0)',
    glass: 'rgba(58, 33, 34, 0.55)',
    glassPressed: 'rgba(74, 44, 44, 0.7)',
    glassStrong: 'rgba(36, 19, 20, 0.92)',
    glassEdge: 'rgba(255, 255, 255, 0.10)',
    glassHighlight: 'rgba(255, 255, 255, 0.08)',
    glassTrack: 'rgba(46, 26, 26, 0.6)',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', display: 'ui-serif', mono: 'ui-monospace' },
  default: { sans: 'normal', display: 'serif', mono: 'monospace' },
  web: {
    sans: 'var(--font-sans)',
    display: 'var(--font-display)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = { half: 2, one: 4, two: 8, three: 16, four: 24, five: 32, six: 64 } as const;

export const Radius = { sm: 12, md: 16, lg: 24, pill: 999 } as const;

export const MaxContentWidth = 800;
