import type { ThemeMode } from '@blueprint/shared-types';

/**
 * Design tokens shared by web and mobile (PRD 2.1, screen-spec UX-04).
 * Neutral canvas; Blueprint Cobalt only for active state, the primary action
 * and progress bars. Defined here once — apps must not hard-code colors.
 */
export interface ThemeColors {
  canvas: string;
  surface: string;
  /** Slightly raised or pressed surface (inputs, chips). */
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  /** Blueprint Cobalt. */
  accent: string;
  /** Text on top of the accent color. */
  onAccent: string;
  /** Pale accent for selected cards. */
  accentSoft: string;
  danger: string;
  onDanger: string;
  dangerSoft: string;
  success: string;
  overlay: string;
}

export type ThemeName = 'light' | 'dark';

export const colors: Record<ThemeName, ThemeColors> = {
  light: {
    canvas: '#F6F7F9',
    surface: '#FFFFFF',
    surfaceAlt: '#EEF0F4',
    border: '#E3E6EB',
    text: '#14161A',
    textMuted: '#5B6270',
    accent: '#2B59FF',
    onAccent: '#FFFFFF',
    accentSoft: '#E9EEFF',
    danger: '#B42318',
    onDanger: '#FFFFFF',
    dangerSoft: '#FDECEA',
    success: '#157F3B',
    overlay: 'rgba(15, 17, 21, 0.45)',
  },
  dark: {
    canvas: '#0F1115',
    surface: '#171A21',
    surfaceAlt: '#1F232C',
    border: '#2A303B',
    text: '#F2F4F8',
    textMuted: '#9AA3B2',
    accent: '#6E8FFF',
    onAccent: '#0F1115',
    accentSoft: '#1D2542',
    danger: '#FF6B5E',
    onDanger: '#0F1115',
    dangerSoft: '#3A1C1A',
    success: '#4CC38A',
    overlay: 'rgba(0, 0, 0, 0.6)',
  },
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;

export const radius = { sm: 8, md: 14, lg: 20, pill: 999 } as const;

export const fontSize = { caption: 12, body: 15, label: 13, title: 22, hero: 28 } as const;

/** One button spec for every primary and secondary button (UX-04). No exceptions. */
export const button = {
  minHeight: 44,
  paddingHorizontal: 16,
  radius: 14,
  fontSize: 13,
  fontWeight: '800',
  lineHeight: 1.2,
} as const;

/** Minimum touch target (UX-05). */
export const touchTarget = 44;

/** Picks light or dark for a theme mode. `system` follows the device. */
export function resolveTheme(mode: ThemeMode, systemPrefersDark: boolean): ThemeName {
  if (mode === 'system') return systemPrefersDark ? 'dark' : 'light';
  return mode;
}

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** CSS custom properties for one theme, e.g. `--bp-canvas: #F6F7F9;`. */
export function toCssVariables(theme: ThemeName): string {
  return Object.entries(colors[theme])
    .map(([name, value]) => `--bp-${kebab(name)}: ${value};`)
    .join(' ');
}

/**
 * Relative luminance contrast ratio of two #RRGGBB colors (WCAG 2.x).
 * Used by tests to keep text readable in both themes.
 */
export function contrastRatio(foreground: string, background: string): number {
  const luminance = (hex: string) => {
    const channels = [1, 3, 5].map((start) => {
      const value = parseInt(hex.slice(start, start + 2), 16) / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a) as [
    number,
    number,
  ];
  return (light + 0.05) / (dark + 0.05);
}
