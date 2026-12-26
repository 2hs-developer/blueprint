import { GOAL_COLORS } from '@blueprint/client';

/** The Korean name of a goal's colour; a colour outside the list has only a general one. */
export const colorName = (color: string | null | undefined): string | null =>
  color
    ? (GOAL_COLORS.find(([code]) => code.toLowerCase() === color.toLowerCase())?.[1] ?? '다른 색')
    : null;

/** "몸, 40%" with the colour the person gave it, for a screen reader. */
export const withColorName = (name: string, color: string | null | undefined): string =>
  color ? `${name}, ${colorName(color)}` : name;

/**
 * The colour a person gave a goal. `silent` where the name of the whole button
 * says it already (`withColorName`).
 */
export function ColorMark({ color, silent }: { color?: string | null; silent?: boolean }) {
  if (!color) return null;
  return (
    <span
      className="st-color"
      style={{ background: color }}
      {...(silent ? { 'aria-hidden': true } : { role: 'img', 'aria-label': colorName(color)! })}
    />
  );
}
