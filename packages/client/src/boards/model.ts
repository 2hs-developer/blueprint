import {
  applyProgressInput,
  mandalartProjector,
  placementsFromCells,
  resolveActiveView,
  type ComputeProgressOptions,
  type MandalartArea,
  type MandalartCell,
  type MandalartProjection,
  type ProgressInput,
  type ProgressState,
} from '@blueprint/core';
import {
  PLAN_TEXT_MIN_LENGTH,
  type Cell,
  type CellFields,
  type GoalLevel,
  type GoalNode,
  type GoalPeriod,
  type GoalStatus,
  type PlanFormat,
  type ProgressLog,
  type ProgressSource,
} from '@blueprint/shared-types';
import { COPY } from '../copy.js';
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

/** Short name on the chip, and the text it fills in. */
export const NEW_PLAN_CHIPS = [
  { label: '건강과 이직', text: '건강 챙기면서 이직 준비하기' },
  { label: '자격증과 운동', text: '자격증 따고 운동 습관 만들기' },
] as const;

export const NEW_PLAN_EXAMPLES = NEW_PLAN_CHIPS.map((chip) => chip.text);

export const NEW_PLAN_MIN_LENGTH = PLAN_TEXT_MIN_LENGTH;
/** What the draft function and a goal title accept. */
export const NEW_PLAN_MAX_LENGTH = 200;

/**
 * How long a new title may be. Titles are never cut on screen, so length is
 * limited when typing instead. Longer titles that already exist stay as they
 * are until they are edited.
 */
export const TITLE_LIMITS = { core: 60, sub: 10, action: 40, board: 20 } as const;

/** Why a title cannot be saved, or null. An unchanged title is always fine. */
export function titleProblem(
  kind: keyof typeof TITLE_LIMITS,
  value: string,
  before?: string,
): string | null {
  const title = value.trim();
  if (title.length === 0) return COPY.goal.required;
  if (title === before) return null;
  const limit = TITLE_LIMITS[kind];
  return title.length > limit ? `${limit}자까지 적을 수 있어요.` : null;
}

/**
 * The year a new plan is for by default. From November on, people plan the
 * coming year, so that one is offered first. The other stays one tap away.
 */
export function defaultPlanYear(now: Date): number {
  return now.getMonth() >= 10 ? now.getFullYear() + 1 : now.getFullYear();
}

/** Why the "next" button is disabled, or null when the input is enough. */
export function newPlanBlocker(text: string): string | null {
  // Counted like `planFromInput` sends it.
  const { length } = text.trim().replace(/\s+/g, ' ');
  if (length === 0) return '한두 줄만 적어 주세요.';
  if (length < NEW_PLAN_MIN_LENGTH) return COPY.newPlan.tooShort;
  return null;
}

/** A board about to be created, plus text that did not fit in its titles. */
export interface PlanToCreate extends NewBoardInput {
  /** Saved as the core goal's memo, so nothing the user wrote is lost. */
  memo: string | null;
  /** Keeps a retry from making a second board (`newChangeId`). */
  change_id?: string;
}

/**
 * Turns the input into a board with its core goal only. A title is never cut:
 * text that is too long for one is kept whole in the memo and the title says
 * which year the plan is for.
 */
export function planFromInput(text: string, year: number): PlanToCreate {
  const goal = text.trim().replace(/\s+/g, ' ').slice(0, NEW_PLAN_MAX_LENGTH);
  const plain = `나의 ${year}년 계획`;
  const fits = goal.length <= TITLE_LIMITS.core;
  return {
    title: goal.length <= TITLE_LIMITS.board ? goal : plain,
    year,
    core_goal: fits ? goal : plain,
    memo: fits ? null : goal,
  };
}

// --- Board (S-03) -----------------------------------------------------------

export type BoardProjection = MandalartProjection<GoalNode>;
export type BoardSquare = MandalartCell<GoalNode>;
export type BoardArea = MandalartArea<GoalNode>;

export interface OpenBoard<TComponent> {
  renderer: ViewRenderer<TComponent>;
  /** What the renderer's own projector made; its component knows the type. */
  layout: unknown;
  /**
   * The 73 squares, in every format: the area screen, the summary and all
   * writes work on them. The same object as `layout` for 9칸 표.
   */
  projection: BoardProjection;
}

/**
 * Projects a board's Goal Graph through `format`, by default the view the board
 * opens in. A view without a renderer here falls back to 9칸 표, so a board is
 * never unreadable. Switching views never touches the goals.
 * `progress`: `progressOptionsFor(detail.board)`, so that a plan counted by its
 * items shows the percent it has everywhere else. Left out: counted as before.
 */
export function openBoard<TComponent>(
  detail: BoardDetail,
  registry: RendererRegistry<TComponent>,
  format?: PlanFormat,
  progress?: ComputeProgressOptions,
): OpenBoard<TComponent> | null {
  const wanted = format ?? resolveActiveView(detail.views)?.view_type ?? 'mandalart';
  const renderer = registry.get(wanted) ?? registry.get('mandalart');
  if (!renderer) return null;
  const view = resolveActiveView(
    detail.views.filter((item) => item.view_type === renderer.viewType),
  );
  const config = {
    ...renderer.projector.parseConfig(view?.config ?? {}),
    // In the database the square of a goal lives in `cells.position_index`.
    ...placementsFromCells(detail.cells),
  };
  const layout: unknown = renderer.projector.project(detail.goals, config, progress);
  const projection = (
    renderer.viewType === 'mandalart'
      ? layout
      : mandalartProjector.project(detail.goals, placementsFromCells(detail.cells), progress)
  ) as BoardProjection;
  return { renderer, layout, projection };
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
    return { kind: 'blocked', reason: '핵심 목표가 없는 계획이에요.' };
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
