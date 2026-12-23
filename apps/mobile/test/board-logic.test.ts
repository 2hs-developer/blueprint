import type { BoardArea, BoardSquare } from '@blueprint/client';
import type { GoalNode } from '@blueprint/shared-types';
import { describe, expect, it } from 'vitest';
import {
  deleteGoalMessage,
  miniGrid,
  nextExampleIndex,
  parseDateText,
  squareLabel,
  squareStatusText,
  stepProgress,
  yearChoices,
} from '../src/lib/board-logic';

function square(overrides: Partial<BoardSquare> & { title?: string | null } = {}): BoardSquare {
  const { title = '건강', ...rest } = overrides;
  return {
    level: 'sub',
    position_index: 0,
    parent_position: null,
    coordinate: { row: 3, col: 3 },
    goal: title === null ? null : ({ id: 'g', title } as GoalNode),
    progress_pct: 60,
    status: 'in_progress',
    derived: false,
    ...rest,
  };
}

describe('stepProgress', () => {
  it('moves by the step and stays inside 0-100', () => {
    expect(stepProgress(50, 10)).toBe(60);
    expect(stepProgress(50, -1)).toBe(49);
    expect(stepProgress(95, 10)).toBe(100);
    expect(stepProgress(3, -10)).toBe(0);
    expect(stepProgress(100, 1)).toBe(100);
    expect(stepProgress(0, -1)).toBe(0);
  });

  it('treats a broken value as 0', () => {
    expect(stepProgress(Number.NaN, 10)).toBe(10);
  });
});

describe('parseDateText', () => {
  it('reads an empty text as "no date"', () => {
    expect(parseDateText('  ')).toEqual({ value: null, error: null });
  });

  it('accepts common ways to type a date and stores YYYY-MM-DD', () => {
    expect(parseDateText('2027-03-31').value).toBe('2027-03-31');
    expect(parseDateText('2027-3-5').value).toBe('2027-03-05');
    expect(parseDateText('2027.03.05').value).toBe('2027-03-05');
    expect(parseDateText('2027/12/01').value).toBe('2027-12-01');
    expect(parseDateText('20270305').value).toBe('2027-03-05');
  });

  it('rejects text that is not a date', () => {
    expect(parseDateText('내일').error).not.toBeNull();
    expect(parseDateText('2027-03').error).not.toBeNull();
    expect(parseDateText('27-03-05').error).not.toBeNull();
  });

  it('rejects dates that do not exist', () => {
    expect(parseDateText('2027-02-30')).toEqual({
      value: null,
      error: '없는 날짜예요. 다시 확인해 주세요.',
    });
    expect(parseDateText('2027-13-01').error).not.toBeNull();
    expect(parseDateText('2028-02-29').value).toBe('2028-02-29');
    expect(parseDateText('1999-01-01').error).not.toBeNull();
  });
});

describe('miniGrid', () => {
  it('puts the sub goal in the centre and marks filled and done squares', () => {
    const area: BoardArea = {
      position_index: 0,
      achievement_pct: 50,
      sub: square(),
      actions: [
        square({ level: 'action', position_index: 0, status: 'done', progress_pct: 100 }),
        square({ level: 'action', position_index: 1, status: 'todo', progress_pct: 0 }),
        square({ level: 'action', position_index: 8, title: null }),
      ],
    };
    expect(miniGrid(area)).toEqual([
      'done',
      'filled',
      'empty',
      'empty',
      'filled',
      'empty',
      'empty',
      'empty',
      'empty',
    ]);
  });
});

describe('square texts', () => {
  it('tells status with words, not colour alone', () => {
    expect(squareStatusText(square({ status: 'done', progress_pct: 100 }))).toBe('✓ 완료');
    expect(squareStatusText(square())).toBe('진행 중 60%');
    expect(squareStatusText(square({ status: 'todo', progress_pct: 0 }))).toBe('0%');
  });

  it('labels a square for screen readers', () => {
    expect(squareLabel(square({ status: 'todo' }))).toBe('건강, 세부 목표, 60%');
    expect(squareLabel(square())).toBe('건강, 세부 목표, 60%, 진행 중');
    expect(squareLabel(square({ level: 'action', title: null }))).toBe('빈 칸, 실행 목표 추가');
  });
});

describe('new plan helpers', () => {
  it('offers this year and the next', () => {
    expect(yearChoices(new Date(2026, 11, 24))).toEqual([2026, 2027]);
  });

  it('cycles through the examples one at a time', () => {
    expect(nextExampleIndex(null, 3)).toBe(0);
    expect(nextExampleIndex(0, 3)).toBe(1);
    expect(nextExampleIndex(2, 3)).toBe(0);
    expect(nextExampleIndex(null, 0)).toBe(0);
  });
});

describe('deleteGoalMessage', () => {
  it('mentions the goals underneath only when there are some', () => {
    expect(deleteGoalMessage(3)).toBe('하위 목표 3개도 함께 삭제됩니다. 되돌릴 수 없어요.');
    expect(deleteGoalMessage(0)).toBe('되돌릴 수 없어요.');
  });
});
