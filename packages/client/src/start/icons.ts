import type { ThemeColors } from '../theme/tokens.js';

/** The line drawings of the first flow (docs/screens/common.md §5), for web and app. */
export interface StartIcon {
  /** Side of the square it is drawn in, also its size on the screen. */
  size: 20 | 24 | 36;
  /** Line width; 0 for shapes that are filled. */
  line: number;
  /** Null: the colour of the text around it. */
  color: keyof ThemeColors | null;
  path?: string;
  circle?: readonly [x: number, y: number, r: number];
  rects?: readonly (readonly [x: number, y: number, width: number, height: number, r: number])[];
}

const NINE = [4, 10, 16].flatMap((y) => [4, 10, 16].map((x) => [x, y, 4.4, 4.4, 1.2] as const));

export const START_ICONS = {
  back: { size: 24, line: 2, color: 'textMuted', path: 'M14.5 6 8.5 12l6 6' },
  close: { size: 24, line: 1.8, color: 'text', path: 'm6 6 12 12M18 6 6 18' },
  next: { size: 20, line: 1.8, color: 'bullet', path: 'm8 5 5 5-5 5' },
  down: { size: 20, line: 1.8, color: 'textMuted', path: 'm5 8 5 5 5-5' },
  check: { size: 24, line: 2.4, color: 'onAccent', path: 'm7 12.5 3.5 3.5L17 9' },
  chosen: { size: 24, line: 2.4, color: 'accent', path: 'm5 12.5 4.5 4.5L19 7.5' },
  plus: { size: 20, line: 2, color: 'accent', path: 'M10 4v12M4 10h12' },
  pencil: {
    size: 20,
    line: 1.6,
    color: 'outline',
    path: 'm4 16 .8-3.4L13 4.4l2.6 2.6-8.2 8.2z',
  },
  today: {
    size: 24,
    line: 1.8,
    color: null,
    circle: [12, 12, 8.5],
    path: 'm8.5 12.3 2.5 2.5 4.6-5',
  },
  plan: { size: 24, line: 0, color: null, rects: NINE },
  list: { size: 24, line: 1.8, color: null, path: 'M4 6h16M4 12h16M4 18h16' },
  mindmap: {
    size: 24,
    line: 1.8,
    color: null,
    circle: [12, 12, 3],
    path: 'M9.5 10.5 5 7M14.5 10.5 19 7M9.5 13.5 5 17M14.5 13.5 19 17',
  },
  mail: {
    size: 36,
    line: 2.4,
    color: 'accent',
    rects: [[4, 8, 28, 21, 4]],
    path: 'm5 11 13 10 13-10',
  },
  finished: { size: 36, line: 3, color: 'accent', path: 'm8 19 7 7 13-14' },
  settings: {
    size: 24,
    line: 1.8,
    color: 'text',
    circle: [12, 12, 3],
    path: 'M10.3 3h3.4l.6 2.6 1.7 1 2.6-.8 1.7 3-2 1.8v2.8l2 1.8-1.7 3-2.6-.8-1.7 1-.6 2.6h-3.4l-.6-2.6-1.7-1-2.6.8-1.7-3 2-1.8v-2.8l-2-1.8 1.7-3 2.6.8 1.7-1z',
  },
} as const satisfies Record<string, StartIcon>;

export type StartIconName = keyof typeof START_ICONS;
