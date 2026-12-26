import { buildGoalTree, computeProgress } from '@blueprint/core';
import {
  BoardSchema,
  BoardViewSchema,
  CellSchema,
  DateOnlySchema,
  GoalNodeSchema,
  GoalRepeatRuleSchema,
  GoalStatusSchema,
  HabitCheckSchema,
  IdSchema,
  ProgressLogSchema,
  ProgressPctSchema,
  TimestampSchema,
  type GoalNode,
  type GoalRepeatRule,
  type GoalStatus,
  type HabitCheck,
  type ProgressLog,
} from '@blueprint/shared-types';
import type { BoardDetail, BoardSummary, ClientSource } from '../boards/api.js';

// --- What is stored ---------------------------------------------------------

/**
 * One board as the server last gave it. The home is computed from this at
 * reading time, so a plan saved yesterday still shows today's list.
 */
export interface SavedPlan {
  detail: BoardDetail;
  logs: ProgressLog[];
  rules: GoalRepeatRule[];
  checks: HabitCheck[];
}

/** Written before a change is sent, to recognise it when the reply is lost. */
export interface SendAttempt {
  /** The goal's newest history row before the first try; null when it had none. */
  last_log_id: string | null;
  /** Progress set elsewhere that this change replaces; null when there is none. */
  replaces_pct: number | null;
}

interface ChangeBase {
  id: string;
  board_id: string;
  goal_id: string;
  /** For messages, also after the goal is gone. */
  title: string;
  /** When the person made the change (device clock). */
  made_at: string;
  attempt: SendAttempt | null;
  /** Tries that ended in an unexplained server error. */
  failures: number;
}

export interface ProgressQueueChange extends ChangeBase {
  kind: 'progress';
  cell_id: string;
  /** The progress the person saw when making the change. */
  base_pct: number;
  /** Always the resulting value, never a step, so sending twice adds nothing. */
  target_pct: number;
  target_status: GoalStatus;
  note: string | null;
  is_undo: boolean;
}

export interface HabitQueueChange extends ChangeBase {
  kind: 'habit';
  date: string;
  checked: boolean;
}

export type QueuedChange = ProgressQueueChange | HabitQueueChange;

export type RefusalReason = 'goal_gone' | 'goal_changed' | 'server_error';

/** Something the person must be told. Kept until they answer it. */
export type SyncNotice =
  /** The change was saved over a value set on another device. */
  | { id: string; kind: 'replaced_other'; change: ProgressQueueChange; other_pct: number }
  /** A newer value from another device was kept; the change was not saved. */
  | { id: string; kind: 'kept_other'; change: ProgressQueueChange; other_pct: number }
  /** The server will not take the change. */
  | { id: string; kind: 'refused'; change: QueuedChange; reason: RefusalReason }
  /** Waiting changes on this device could not be read back. */
  | { id: string; kind: 'damaged' };

export interface ChangeQueue {
  changes: QueuedChange[];
  notices: SyncNotice[];
}

// --- Validation of stored data ------------------------------------------------

type Raw = Record<string, unknown>;

function check(condition: boolean): asserts condition {
  if (!condition) throw new TypeError('invalid offline data');
}

export function parseSavedPlan(value: unknown, userId: string, boardId: string): SavedPlan {
  const raw = value as Raw;
  const detail = raw.detail as Raw;
  const plan: SavedPlan = {
    detail: {
      board: BoardSchema.parse(detail.board),
      views: BoardViewSchema.array().parse(detail.views),
      goals: GoalNodeSchema.array().parse(detail.goals),
      cells: CellSchema.array().parse(detail.cells),
    },
    logs: ProgressLogSchema.array().parse(raw.logs),
    rules: GoalRepeatRuleSchema.array().parse(raw.rules),
    checks: HabitCheckSchema.array().parse(raw.checks),
  };
  check(plan.detail.board.id === boardId && plan.detail.board.user_id === userId);
  for (const row of [...plan.detail.goals, ...plan.detail.views, ...plan.rules, ...plan.checks]) {
    check(row.board_id === boardId && row.user_id === userId);
  }
  check(plan.detail.cells.every((cell) => cell.board_id === boardId));
  // Throws when the goals do not form a tree.
  buildGoalTree(plan.detail.goals);
  return plan;
}

export function parseSavedBoards(value: unknown, userId: string): BoardSummary[] {
  check(Array.isArray(value));
  return (value as Raw[]).map((item) => {
    const board = BoardSchema.parse(item.board);
    check(board.user_id === userId);
    return { board, achievement_pct: ProgressPctSchema.parse(item.achievement_pct) };
  });
}

function parseChange(value: unknown): QueuedChange {
  const raw = value as Raw;
  const attempt = raw.attempt as Raw | null;
  check(typeof raw.title === 'string' && Number.isInteger(raw.failures));
  const base: ChangeBase = {
    id: IdSchema.parse(raw.id),
    board_id: IdSchema.parse(raw.board_id),
    goal_id: IdSchema.parse(raw.goal_id),
    title: raw.title,
    made_at: TimestampSchema.parse(raw.made_at),
    attempt:
      attempt === null
        ? null
        : {
            last_log_id: IdSchema.nullable().parse(attempt.last_log_id),
            replaces_pct: ProgressPctSchema.nullable().parse(attempt.replaces_pct),
          },
    failures: raw.failures as number,
  };
  if (raw.kind === 'habit') {
    check(typeof raw.checked === 'boolean');
    return {
      ...base,
      kind: 'habit',
      date: DateOnlySchema.parse(raw.date),
      checked: raw.checked,
    };
  }
  check(raw.kind === 'progress' && typeof raw.is_undo === 'boolean');
  check(raw.note === null || typeof raw.note === 'string');
  return {
    ...base,
    kind: 'progress',
    cell_id: IdSchema.parse(raw.cell_id),
    base_pct: ProgressPctSchema.parse(raw.base_pct),
    target_pct: ProgressPctSchema.parse(raw.target_pct),
    target_status: GoalStatusSchema.parse(raw.target_status),
    note: raw.note,
    is_undo: raw.is_undo,
  };
}

function parseNotice(value: unknown): SyncNotice {
  const raw = value as Raw;
  const id = IdSchema.parse(raw.id);
  if (raw.kind === 'damaged') return { id, kind: 'damaged' };
  const change = parseChange(raw.change);
  if (raw.kind === 'refused') {
    const reason = raw.reason as RefusalReason;
    check(['goal_gone', 'goal_changed', 'server_error'].includes(reason));
    return { id, kind: 'refused', change, reason };
  }
  check(raw.kind === 'replaced_other' || raw.kind === 'kept_other');
  check(change.kind === 'progress');
  return { id, kind: raw.kind, change, other_pct: ProgressPctSchema.parse(raw.other_pct) };
}

/** Reads the queue entry by entry: one bad entry does not take the others with it. */
export function parseQueue(value: unknown, newId: () => string): ChangeQueue {
  const raw = value as Raw;
  check(Array.isArray(raw.changes) && Array.isArray(raw.notices));
  let damaged = false;
  const keep = <T>(items: unknown[], parse: (item: unknown) => T): T[] =>
    items.flatMap((item) => {
      try {
        return [parse(item)];
      } catch {
        damaged = true;
        return [];
      }
    });
  const changes = keep(raw.changes, parseChange);
  const notices = keep(raw.notices, parseNotice);
  if (damaged) notices.push({ id: newId(), kind: 'damaged' });
  return { changes, notices };
}

// --- Showing a change before the server has it --------------------------------

/**
 * The plan as it looks with a change made. Doing it twice is the same as once.
 * A habit's percentage is left alone: it needs every check of the habit, and
 * only this week's are saved.
 */
export function applyChange(
  plan: SavedPlan,
  change: QueuedChange,
  source: ClientSource,
): SavedPlan {
  const goal = plan.detail.goals.find((item) => item.id === change.goal_id);
  if (!goal) return plan;
  const log = {
    id: change.id,
    cell_id: plan.detail.cells.find((cell) => cell.goal_node_id === goal.id)?.id ?? null,
    goal_node_id: goal.id,
    delta_note: null,
    previous_pct: goal.progress_pct,
    new_pct: goal.progress_pct,
    source,
    habit_date: null,
    habit_checked: null,
    is_undo: false,
    logged_at: change.made_at,
  } satisfies ProgressLog;

  if (change.kind === 'habit') {
    const same = (row: HabitCheck) =>
      row.goal_node_id === goal.id && row.check_date === change.date;
    if (plan.checks.some(same) === change.checked) return plan;
    return {
      ...plan,
      checks: change.checked
        ? [
            ...plan.checks,
            {
              id: change.id,
              user_id: goal.user_id,
              board_id: goal.board_id,
              goal_node_id: goal.id,
              check_date: change.date,
              source,
              created_at: change.made_at,
            },
          ]
        : plan.checks.filter((row) => !same(row)),
      logs: [...plan.logs, { ...log, habit_date: change.date, habit_checked: change.checked }],
    };
  }

  const locked =
    plan.detail.goals.some((item) => item.parent_goal_id === goal.id) ||
    plan.rules.some((rule) => rule.goal_node_id === goal.id);
  // The server will refuse it, so do not show it as done.
  if (locked) return plan;
  if (goal.progress_pct === change.target_pct && goal.status === change.target_status) return plan;

  const changed = plan.detail.goals.map((item) =>
    item.id === goal.id
      ? { ...item, progress_pct: change.target_pct, status: change.target_status }
      : item,
  );
  const computed = computeProgress(buildGoalTree(changed));
  const goals = changed.map((item): GoalNode => {
    const value = computed.get(item.id);
    return value?.derived
      ? { ...item, progress_pct: value.progress_pct, status: value.status }
      : item;
  });
  const byId = new Map(goals.map((item) => [item.id, item]));
  return {
    ...plan,
    detail: {
      ...plan.detail,
      goals,
      cells: plan.detail.cells.map((cell) => {
        const { progress_pct, status } = byId.get(cell.goal_node_id) ?? cell;
        return { ...cell, progress_pct, status };
      }),
    },
    logs:
      goal.progress_pct === change.target_pct
        ? plan.logs
        : [
            ...plan.logs,
            {
              ...log,
              delta_note: change.note,
              new_pct: change.target_pct,
              is_undo: change.is_undo,
            },
          ],
  };
}

// --- What to do with a change on replay ----------------------------------------

export type ReplayDecision =
  | { action: 'already_saved' }
  | { action: 'keep_other'; other_pct: number }
  | { action: 'send'; replaces_pct: number | null };

/** History rows newer than the marker. `logs` are newest first. */
function logsSince(logs: readonly ProgressLog[], attempt: SendAttempt): readonly ProgressLog[] {
  const index = logs.findIndex((log) => log.id === attempt.last_log_id);
  return index < 0 ? logs : logs.slice(0, index);
}

/**
 * Compares a progress change with the goal on the server.
 *
 * The last edit wins (issue #9), by the time each was made: a value set
 * elsewhere after this change is kept, an older one is replaced. An undo
 * never replaces someone else's value. The caller reports both cases.
 */
export function decideProgress(
  change: ProgressQueueChange,
  goal: Pick<GoalNode, 'progress_pct' | 'status' | 'updated_at'>,
  logs: readonly ProgressLog[],
  source: ClientSource,
): ReplayDecision {
  const landed =
    change.attempt !== null &&
    logsSince(logs, change.attempt).some(
      (log) =>
        log.source === source &&
        log.habit_date === null &&
        log.new_pct === change.target_pct &&
        log.delta_note === change.note &&
        (log.is_undo ?? false) === change.is_undo,
    );
  if (landed) return { action: 'already_saved' };
  // A note is worth sending even when the value is already there.
  if (
    change.note === null &&
    goal.progress_pct === change.target_pct &&
    goal.status === change.target_status
  ) {
    return { action: 'already_saved' };
  }
  if (goal.progress_pct === change.base_pct || goal.progress_pct === change.target_pct) {
    return { action: 'send', replaces_pct: null };
  }
  const other = logs.find((log) => log.previous_pct !== log.new_pct);
  const otherMadeAt = Date.parse(other?.logged_at ?? goal.updated_at);
  return change.is_undo || otherMadeAt > Date.parse(change.made_at)
    ? { action: 'keep_other', other_pct: goal.progress_pct }
    : { action: 'send', replaces_pct: goal.progress_pct };
}

/**
 * A check is a yes or no for one date, so two devices rarely disagree: when
 * the server already says the same, nothing is sent; otherwise it is.
 */
export function decideHabit(
  change: HabitQueueChange,
  checks: readonly HabitCheck[],
  logs: readonly ProgressLog[],
  source: ClientSource,
): ReplayDecision {
  const checked = checks.some((row) => row.check_date === change.date);
  const landed =
    change.attempt !== null &&
    logsSince(logs, change.attempt).some(
      (log) =>
        log.source === source &&
        log.habit_date === change.date &&
        log.habit_checked === change.checked,
    );
  return checked === change.checked || landed
    ? { action: 'already_saved' }
    : { action: 'send', replaces_pct: null };
}
