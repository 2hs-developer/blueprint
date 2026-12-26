import {
  applyProgressInput,
  placementsFromCells,
  resolveActiveView,
  type MandalartArea,
  type MandalartCell,
  type MandalartProjection,
  type ProgressInput,
  type ProgressState,
} from '@blueprint/core';
import type {
  Cell,
  CellFields,
  GoalLevel,
  GoalNode,
  GoalPeriod,
  GoalStatus,
  ProgressLog,
  ProgressSource,
} from '@blueprint/shared-types';
import type { RendererRegistry, ViewRenderer } from '../views/renderers.js';
import type { BoardDetail, BoardSummary, NewBoardInput } from './api.js';

// --- Labels -----------------------------------------------------------------

export const LEVEL_LABELS: Record<GoalLevel, string> = {
  core: '핵심 목표',
  sub: '세부 목표',
  action: '실행 목표',
};

export const STATUS_OPTIONS = [
  ['todo', '할 일'],
  ['in_progress', '진행 중'],
  ['done', '완료'],
] as const satisfies readonly (readonly [GoalStatus, string])[];

export const PERIOD_OPTIONS = [
  ['year', '연간'],
  ['half', '반기'],
  ['quarter', '분기'],
  ['month', '월간'],
  ['week', '주간'],
  ['day', '매일'],
] as const satisfies readonly (readonly [GoalPeriod, string])[];

const SOURCE_LABELS: Record<ProgressSource, string> = {
  app: '앱',
  web: '웹',
  widget: '위젯',
  mcp: 'AI',
};

/** Colours a goal, an area or a board can be given. Readable in both themes. */
export const GOAL_COLORS = [
  ['#2B59FF', '코발트'],
  ['#0E9F6E', '초록'],
  ['#D97706', '주황'],
  ['#DC2626', '빨강'],
  ['#7C3AED', '보라'],
  ['#DB2777', '분홍'],
  ['#0891B2', '청록'],
  ['#64748B', '회색'],
] as const;

// --- Home (S-01) ------------------------------------------------------------

export interface BoardShelf {
  /** Years that have boards, newest first. */
  years: number[];
  /** The year chips are shown only when there is more than one year. */
  showYearFilter: boolean;
  active: BoardSummary[];
  archived: BoardSummary[];
}

/** Splits boards into the active list and the archive, optionally by year. */
export function shelveBoards(boards: readonly BoardSummary[], year: number | null): BoardShelf {
  const years = [...new Set(boards.map((item) => item.board.year))].sort((a, b) => b - a);
  const inYear = boards.filter((item) => year === null || item.board.year === year);
  return {
    years,
    showYearFilter: years.length > 1,
    active: inYear.filter((item) => !item.board.is_archived),
    archived: inYear.filter((item) => item.board.is_archived),
  };
}

// --- New plan (S-02) --------------------------------------------------------

export const NEW_PLAN_EXAMPLES = [
  '2027년에는 건강을 챙기면서 이직 준비도 하고 싶어',
  '올해 안에 사이드 프로젝트를 출시하고 꾸준히 운동하기',
  '영어 회화와 저축, 두 가지를 놓치지 않는 한 해',
] as const;

export const NEW_PLAN_MIN_LENGTH = 5;
export const NEW_PLAN_MAX_LENGTH = 200;

/**
 * The year a new plan is for by default. From November on, people plan the
 * coming year, so that one is offered first. The other stays one tap away.
 */
export function defaultPlanYear(now: Date): number {
  return now.getMonth() >= 10 ? now.getFullYear() + 1 : now.getFullYear();
}

/** Why the "next" button is disabled, or null when the input is enough. */
export function newPlanBlocker(text: string): string | null {
  const length = text.trim().length;
  if (length === 0) return '한두 줄만 적어 주세요.';
  if (length < NEW_PLAN_MIN_LENGTH) return '조금만 더 자세히 적어 주세요.';
  return null;
}

/**
 * Turns the one-line input into a board: the text becomes the core goal and
 * a short form of it the board title. (The AI draft of sub goals is issue #8.)
 */
export function planFromInput(text: string, year: number): NewBoardInput {
  const goal = text.trim().replace(/\s+/g, ' ').slice(0, NEW_PLAN_MAX_LENGTH);
  const title = goal.length > 30 ? `${goal.slice(0, 29).trimEnd()}…` : goal;
  return { title, year, core_goal: goal };
}

// --- Board (S-03) -----------------------------------------------------------

export type BoardProjection = MandalartProjection<GoalNode>;
export type BoardSquare = MandalartCell<GoalNode>;
export type BoardArea = MandalartArea<GoalNode>;

export interface OpenBoard<TComponent> {
  renderer: ViewRenderer<TComponent>;
  projection: BoardProjection;
}

/**
 * Projects a board's Goal Graph through its active view. Returns null when
 * the view has no renderer yet. Switching views never touches the goals.
 */
export function openBoard<TComponent>(
  detail: BoardDetail,
  registry: RendererRegistry<TComponent>,
  viewId?: string | null,
): OpenBoard<TComponent> | null {
  const view = resolveActiveView(detail.views, viewId);
  const renderer = registry.get(view?.view_type ?? 'mandalart');
  if (!renderer) return null;
  const config = {
    ...renderer.projector.parseConfig(view?.config ?? {}),
    // In the database the square of a goal lives in `cells.position_index`.
    ...placementsFromCells(detail.cells),
  };
  return { renderer, projection: renderer.projector.project(detail.goals, config) };
}

/** The mandalart cell row of a goal: needed to address writes. */
export function cellOfGoal(detail: BoardDetail, goalId: string): Cell | undefined {
  return detail.cells.find((cell) => cell.goal_node_id === goalId);
}

/** What a tap on a square means: edit its goal, or add one there. */
export type SquareTarget =
  | { kind: 'edit'; goal: GoalNode; cell: Cell; derived: boolean }
  | {
      kind: 'add';
      level: Exclude<GoalLevel, 'core'>;
      parentCellId: string;
      position: number;
    }
  /** An action square whose area has no sub goal yet. */
  | { kind: 'blocked'; reason: string };

export function targetOfSquare(
  detail: BoardDetail,
  projection: BoardProjection,
  square: BoardSquare,
): SquareTarget {
  if (square.goal) {
    const cell = cellOfGoal(detail, square.goal.id);
    if (cell) return { kind: 'edit', goal: square.goal, cell, derived: square.derived };
    return { kind: 'blocked', reason: '이 목표는 아직 준비 중이에요. 잠시 뒤 다시 시도해 주세요.' };
  }
  if (square.level === 'core') {
    return { kind: 'blocked', reason: '핵심 목표가 없는 보드예요.' };
  }
  const parentGoal =
    square.level === 'sub'
      ? projection.core.goal
      : projection.areas.find((area) => area.position_index === square.parent_position)?.sub.goal;
  const parentCell = parentGoal ? cellOfGoal(detail, parentGoal.id) : undefined;
  if (!parentCell) {
    return { kind: 'blocked', reason: '먼저 이 영역의 세부 목표를 정해 주세요.' };
  }
  return {
    kind: 'add',
    level: square.level,
    parentCellId: parentCell.id,
    position: square.position_index,
  };
}

/** Number of goals under a goal, for the delete confirmation. */
export function countDescendants(goals: readonly GoalNode[], goalId: string): number {
  const children = goals.filter((goal) => goal.parent_goal_id === goalId);
  return children.reduce((sum, child) => sum + 1 + countDescendants(goals, child.id), 0);
}

// --- Goal editing (S-04) ----------------------------------------------------

export interface GoalDraft {
  title: string;
  memo: string;
  target_date: string | null;
  color: string | null;
}

export function draftOf(goal: GoalNode): GoalDraft {
  return {
    title: goal.title,
    memo: goal.memo ?? '',
    target_date: goal.target_date,
    color: goal.color,
  };
}

export function goalDraftError(draft: GoalDraft): string | null {
  if (draft.title.trim().length === 0) return '목표를 입력해 주세요.';
  if (draft.title.trim().length > 200) return '목표는 200자까지 적을 수 있어요.';
  if (draft.memo.length > 5000) return '메모는 5,000자까지 적을 수 있어요.';
  return null;
}

/** Only the fields that changed, in the shape `upsert_cell` takes. */
export function changedFields(goal: GoalNode, draft: GoalDraft): CellFields {
  const fields: CellFields = {};
  if (draft.title.trim() !== goal.title) fields.title = draft.title.trim();
  if (draft.memo !== (goal.memo ?? '')) fields.memo = draft.memo === '' ? null : draft.memo;
  if (draft.target_date !== goal.target_date) fields.target_date = draft.target_date;
  if (draft.color !== goal.color) fields.color = draft.color;
  return fields;
}

export interface ProgressPreview extends ProgressState {
  /** Set when the rules changed something the user did not ask for directly. */
  notice: string | null;
}

/** Applies a progress or status input with the consistency rules (PRD 4.4-6). */
export function previewProgress(current: ProgressState, input: ProgressInput): ProgressPreview {
  const next = applyProgressInput(current, input);
  let notice: string | null = null;
  if (input.status !== undefined && next.progress_pct !== current.progress_pct) {
    notice = `진행률을 ${next.progress_pct}%로 맞췄어요`;
  } else if (input.progress_pct !== undefined && next.status !== current.status) {
    const label = STATUS_OPTIONS.find(([value]) => value === next.status)?.[1] ?? '';
    notice = `상태를 '${label}'(으)로 맞췄어요`;
  }
  return { ...next, notice };
}

/** One history line: "30% → 60% · 웹". */
export function describeLog(log: ProgressLog): string {
  if (log.habit_date !== null && log.habit_checked !== null) {
    // A habit check: the date matters, the percentage often does not move.
    const [, month, day] = log.habit_date.split('-').map(Number);
    const action = log.habit_checked ? '체크' : '체크 해제';
    return `${month}월 ${day}일 ${action} · ${SOURCE_LABELS[log.source]}`;
  }
  return `${log.previous_pct}% → ${log.new_pct}% · ${SOURCE_LABELS[log.source]}`;
}

export function periodLabel(period: GoalPeriod | null): string {
  return PERIOD_OPTIONS.find(([value]) => value === period)?.[1] ?? '정하지 않음';
}
