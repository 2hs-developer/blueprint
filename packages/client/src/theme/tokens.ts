import type { ThemeMode } from '@blueprint/shared-types';

/**
 * Design tokens shared by web and mobile. Values follow the confirmed design
 * (docs/design/final-v2.html section A, changed by options.html and D-46).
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
  /** Empty check circles, sheet handles, position dots (3:1 on the canvas). */
  outline: string;
  /** Border of a text field that sits on the canvas. */
  inputBorder: string;
  /** Squares of the "what you will get" preview, before and after typing. */
  previewTile: string;
  previewTileFilled: string;
  /** Dots in front of read-only lists. Decorative. */
  bullet: string;
  /** 13px text, letters in a week circle, 0%, the label of a disabled button. */
  textSmall: string;
  /** A main button that cannot be pressed. Its label is `textSmall`. */
  disabled: string;
  /** The faint example inside an empty field. */
  placeholder: string;
  /** The nine squares of the example under the first question, and their centre. */
  exampleTile: string;
  exampleTileCenter: string;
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
    outline: '#808999',
    inputBorder: '#D3D8E1',
    previewTile: '#E6E9EF',
    previewTileFilled: '#D9E2FF',
    bullet: '#A3ABBA',
    textSmall: '#454C59',
    disabled: '#DDE1E8',
    placeholder: '#6B7280',
    exampleTile: '#DEE2EA',
    exampleTileCenter: '#CFD9FB',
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
    outline: '#737D8F',
    inputBorder: '#3A4250',
    previewTile: '#1F232C',
    previewTileFilled: '#26325C',
    bullet: '#5F6878',
    textSmall: '#C3CAD6',
    disabled: '#2A303B',
    placeholder: '#9AA3B2',
    exampleTile: '#2A303B',
    exampleTileCenter: '#26325C',
  },
};

/**
 * Every gap and padding is one of 8, 16, 24, 32, 40. Screen side padding 24,
 * inside a group 8, between groups 16-24, between large areas 40.
 */
export const spacing = {
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 40,
} as const;

/** The small steps of the first flow (docs/screens/common.md §1), between the ones above. */
export const spacingFine = { xs: 4, snug: 12, roomy: 20 } as const;

/**
 * What stays free at the edges of a screen or sheet, on top of the bars of the
 * phone: a button never touches the clock above or the navigation bar below.
 */
export const edge = {
  /** Above a row of buttons, whose words have space of their own. */
  top: 16,
  /** Above a title that comes first. */
  title: 24,
  bottom: 16,
} as const;

/** Space below the last thing. `inset`: the bar of the phone; `least`: without one. */
export const bottomSpace = (inset: number, least: number): number =>
  Math.max(least, inset + edge.bottom);

/**
 * sm: skeletons. md: buttons, inputs, tiles, cards in a list. lg: large cards,
 * sheets. check: the tick square. chip: half of a 44px chip.
 */
export const radius = { sm: 8, md: 16, lg: 24, pill: 999, check: 7, chip: 22 } as const;

/**
 * caption: secondary information. body: everything people read or press.
 * heading: sheet titles. title: the one sentence of a screen. display: the
 * number of a small widget. mark: the letter inside a week circle.
 */
export const fontSize = {
  caption: 13,
  body: 16,
  heading: 20,
  title: 24,
  display: 40,
  mark: 14,
} as const;

/** `bold` is only for 20px and up (taste rule T-9); emphasis below that is colour. */
export const fontWeight = { regular: '400', medium: '500', bold: '700' } as const;

export const lineHeight = { body: 1.5, heading: 1.4, title: 1.35, display: 1.3 } as const;

/** Whole pixels, so no row ends on half a pixel (docs/screens/common.md §2). */
export const lineHeightPx = { caption: 20, body: 24, heading: 28, title: 32, mark: 32 } as const;

/** One button spec for every primary and secondary button. */
export const button = {
  minHeight: 56,
  paddingHorizontal: 16,
  radius: 16,
  fontSize: 16,
  fontWeight: '500',
  lineHeight: 1.5,
} as const;

/** Icon buttons and quiet buttons. Never below 44 (UX-05). */
export const touchTarget = 48;

/** Chips, weekday buttons and lines of text that can be pressed. */
export const touchTargetSmall = 44;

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
