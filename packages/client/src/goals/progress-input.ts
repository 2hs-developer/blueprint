import { PROGRESS_MAX, PROGRESS_MIN } from '@blueprint/shared-types';
import { COPY } from '../copy.js';

/** Dragging, tapping the bar and the arrow keys move in steps of 10 (D-46, 1-B). */
export const SLIDER_STEP = 10;
/** A finger that moved this far (px) is dragging; less is a tap. */
export const SLIDER_DRAG_THRESHOLD = 8;
/** Half the width of the area around the knob that counts as the knob (px). */
export const SLIDER_KNOB_REACH = 24;

const clamp = (value: number) => Math.min(PROGRESS_MAX, Math.max(PROGRESS_MIN, value));

/** The step nearest to a place on the bar: 0 is the left end, 1 the right end. */
export function progressAtRatio(ratio: number): number {
  return clamp(Math.round((ratio * PROGRESS_MAX) / SLIDER_STEP) * SLIDER_STEP);
}

/** One arrow key press. From 37% up goes to 40, down to 30. */
export function stepProgress(current: number, direction: 1 | -1): number {
  const next =
    direction === 1
      ? Math.floor(current / SLIDER_STEP) * SLIDER_STEP + SLIDER_STEP
      : Math.ceil(current / SLIDER_STEP) * SLIDER_STEP - SLIDER_STEP;
  return clamp(next);
}

export function isSliderDrag(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) >= SLIDER_DRAG_THRESHOLD;
}

/** Whether a press at `x` is on the knob. Both are px from the bar's left end. */
export function isOnKnob(x: number, knobX: number): boolean {
  return Math.abs(x - knobX) <= SLIDER_KNOB_REACH;
}

export type ProgressEntry = { ok: true; value: number } | { ok: false; error: string };

/** Direct entry: a whole number from 0 to 100, nothing else. */
export function parseProgressEntry(text: string): ProgressEntry {
  const trimmed = text.trim().replace(/%$/, '').trim();
  const value = /^\d{1,3}$/.test(trimmed) ? Number(trimmed) : NaN;
  return value >= PROGRESS_MIN && value <= PROGRESS_MAX
    ? { ok: true, value }
    : { ok: false, error: COPY.goal.entryError };
}
