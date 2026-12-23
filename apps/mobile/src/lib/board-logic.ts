import { LEVEL_LABELS, type BoardArea, type BoardSquare } from '@blueprint/client';

// Pure helpers for the board screens. No React Native imports: unit tested.

/** Moves a 0-100 value by `delta`, staying inside 0-100. */
export function stepProgress(current: number, delta: number): number {
  const base = Number.isFinite(current) ? Math.round(current) : 0;
  return Math.max(0, Math.min(100, base + Math.round(delta)));
}

export interface DateTextResult {
  /** The date to store: `YYYY-MM-DD`, or null for "no date". */
  value: string | null;
  error: string | null;
}

/**
 * Checks a typed target date. Empty means "no date". Accepts `2027-3-5`,
 * `2027.03.05`, `2027/03/05` and `20270305`, and stores `2027-03-05`.
 */
export function parseDateText(text: string): DateTextResult {
  const trimmed = text.trim();
  if (trimmed === '') return { value: null, error: null };
  const invalid = { value: null, error: '날짜는 2027-03-31처럼 적어 주세요.' };
  const match =
    /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/.exec(trimmed) ??
    /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  if (!match) return invalid;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const real =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  if (!real || year < 2000 || year > 2100) {
    return { value: null, error: '없는 날짜예요. 다시 확인해 주세요.' };
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return { value: `${year}-${pad(month)}-${pad(day)}`, error: null };
}

export type MiniDot = 'empty' | 'filled' | 'done';

/**
 * The nine dots of an area tile, row-major: the sub goal in the centre and
 * its actions around it. Hints at how much of the area is filled and done.
 */
export function miniGrid(area: BoardArea): MiniDot[] {
  const dot = (square: BoardSquare | undefined): MiniDot =>
    !square?.goal ? 'empty' : square.status === 'done' ? 'done' : 'filled';
  return Array.from({ length: 9 }, (_, inner) =>
    inner === 4
      ? dot(area.sub)
      : dot(area.actions.find((square) => square.position_index === inner)),
  );
}

/** Short status text shown on a square; never colour alone. */
export function squareStatusText(square: BoardSquare): string {
  if (square.status === 'done') return '✓ 완료';
  if (square.status === 'in_progress') return `진행 중 ${square.progress_pct}%`;
  return `${square.progress_pct}%`;
}

/** Screen-reader label of a square, e.g. "건강, 세부 목표, 60%". */
export function squareLabel(square: BoardSquare): string {
  const level = LEVEL_LABELS[square.level];
  if (!square.goal) return `빈 칸, ${level} 추가`;
  const status =
    square.status === 'done' ? ', 완료' : square.status === 'in_progress' ? ', 진행 중' : '';
  return `${square.goal.title}, ${level}, ${square.progress_pct}%${status}`;
}

/** The years offered when creating a plan: this year and the next. */
export function yearChoices(now: Date): [number, number] {
  const year = now.getFullYear();
  return [year, year + 1];
}

/** Which example to show next; cycles through one at a time. */
export function nextExampleIndex(current: number | null, count: number): number {
  if (count <= 0) return 0;
  return current === null ? 0 : (current + 1) % count;
}

/** Delete confirmation text for a goal with `descendants` goals under it. */
export function deleteGoalMessage(descendants: number): string {
  const tail = '되돌릴 수 없어요.';
  return descendants > 0 ? `하위 목표 ${descendants}개도 함께 삭제됩니다. ${tail}` : tail;
}
