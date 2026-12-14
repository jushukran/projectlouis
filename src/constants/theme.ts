/**
 * Brand tokens. Change `Brand` and the two palettes for a new app (pull colours from the client's site or logo);
 * a business's own colours are laid over these after sign-in (src/lib/brand.ts, contrast-checked).
 * `primary` fills buttons (onPrimary text on it); `tint` is accent text/icons on the page background, so in dark
 * mode it is lighter than `primary`. The `*Soft` colours are badge/notice backgrounds.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Brand = {
  name: 'Project Louis',
  tagline: 'Run your business',
  ink: '#1B2A41',
  deep: '#0F1A2B',
  primary: '#3559E0',
  light: '#8FB3FF',
  accent: '#F2A541',
} as const;

export const Colors = {
  light: {
    text: '#172033',
    textSecondary: '#5B6578',
    background: '#F3F5F9',
    surface: '#FFFFFF',
    raised: '#FFFFFF',
    backgroundElement: '#E6EAF2',
    backgroundSelected: '#D7DEEB',
    border: '#D9DFEA',
    primary: Brand.primary,
    onPrimary: '#FFFFFF',
    tint: Brand.primary,
    tintSoft: '#E2E9FD',
    onTint: '#FFFFFF',
    accent: Brand.accent,
    onAccent: Brand.deep,
    header: Brand.ink,
    onHeader: '#FFFFFF',
    danger: '#C8302F',
    dangerSoft: '#FBE7E6',
    success: '#1E8A57',
    successSoft: '#DFF3E9',
    warning: '#A86200',
    warningSoft: '#FFF0D4',
    shadow: 'rgba(15, 26, 43, 0.08)',
  },
  dark: {
    text: '#E8EDF6',
    textSecondary: '#9AA6BC',
    background: '#0C121D',
    surface: '#141C2B',
    raised: '#25304A',
    backgroundElement: '#1A2336',
    backgroundSelected: '#222D45',
    border: '#24304A',
    primary: '#4468EA',
    onPrimary: '#FFFFFF',
    tint: Brand.light,
    tintSoft: '#1C2A4F',
    onTint: '#0A1430',
    accent: Brand.accent,
    onAccent: Brand.deep,
    header: '#101827',
    onHeader: '#FFFFFF',
    danger: '#FF7A75',
    dangerSoft: '#3B1820',
    success: '#4ADB97',
    successSoft: '#0E3A2A',
    warning: '#FFB84D',
    warningSoft: '#3A2A0C',
    shadow: 'rgba(0, 0, 0, 0)',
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

export const Radius = { sm: 10, md: 14, lg: 18, pill: 999 } as const;

export const MaxContentWidth = 800;
