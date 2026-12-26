import {
  GOAL_CHILD_SLOT_COUNT,
  PROGRESS_MAX,
  PROGRESS_MIN,
  type GoalStatus,
} from '@blueprint/shared-types';
import type { GoalLike, GoalTree } from '../goal-graph/tree.js';

// Progress and achievement rules — PRD 4.4.

export interface ProgressState {
  status: GoalStatus;
  progress_pct: number;
}

export interface ProgressInput {
  progress_pct?: number;
  status?: GoalStatus;
}

/** Rounds to an integer; .5 rounds up (PRD 4.4-5). */
export function roundHalfUp(value: number): number {
  return Math.floor(value + 0.5);
}

export function clampPct(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError(`progress must be a finite number: ${value}`);
  return Math.min(PROGRESS_MAX, Math.max(PROGRESS_MIN, roundHalfUp(value)));
}

/** Status of a goal whose progress is calculated from its children. */
export function statusForPct(pct: number): GoalStatus {
  if (pct >= PROGRESS_MAX) return 'done';
  if (pct <= PROGRESS_MIN) return 'todo';
  return 'in_progress';
}

/** `done` means 100 and 100 means `done`; `todo` means 0 (PRD 4.4-6). */
export function isConsistent({ status, progress_pct }: ProgressState): boolean {
  if (status === 'done') return progress_pct === PROGRESS_MAX;
  if (progress_pct === PROGRESS_MAX) return false;
  if (status === 'todo') return progress_pct === PROGRESS_MIN;
  return true;
}

/** Repairs an inconsistent pair. The percentage wins over the status. */
export function normalizeProgress(state: ProgressState): ProgressState {
  const progress_pct = clampPct(state.progress_pct);
  if (progress_pct === PROGRESS_MAX) return { status: 'done', progress_pct };
  if (state.status === 'done') return { status: statusForPct(progress_pct), progress_pct };
  if (state.status === 'todo' && progress_pct > PROGRESS_MIN) {
    return { status: 'in_progress', progress_pct };
  }
  return { status: state.status, progress_pct };
}

/**
 * Applies a direct edit (slider, status choice, complete toggle, MCP
 * `update_progress`) to a goal without children and returns the new state.
 *
 * - status `done` sets 100, status `todo` sets 0.
 * - status `in_progress` keeps the percentage, capped at 99.
 * - a percentage alone: 100 -> done, 1..99 -> in_progress,
 *   0 -> stays in_progress if it was, otherwise todo.
 * - when both are given and disagree, `done`/`todo` win; 100 always means done.
 */
export function applyProgressInput(current: ProgressState, input: ProgressInput): ProgressState {
  const base = normalizeProgress(current);
  const requestedPct = input.progress_pct === undefined ? undefined : clampPct(input.progress_pct);

  if (input.status === 'done') return { status: 'done', progress_pct: PROGRESS_MAX };
  if (input.status === 'todo') return { status: 'todo', progress_pct: PROGRESS_MIN };

  if (input.status === 'in_progress') {
    if (requestedPct === PROGRESS_MAX) return { status: 'done', progress_pct: PROGRESS_MAX };
    const pct = requestedPct ?? Math.min(base.progress_pct, PROGRESS_MAX - 1);
    return { status: 'in_progress', progress_pct: pct };
  }

  if (requestedPct === undefined) return base;
  if (requestedPct === PROGRESS_MAX) return { status: 'done', progress_pct: PROGRESS_MAX };
  if (requestedPct > PROGRESS_MIN) return { status: 'in_progress', progress_pct: requestedPct };
  return {
    status: base.status === 'in_progress' ? 'in_progress' : 'todo',
    progress_pct: PROGRESS_MIN,
  };
}

/** Flips between complete (100, done) and not started (0, todo). */
export function toggleComplete(current: ProgressState): ProgressState {
  return normalizeProgress(current).status === 'done'
    ? { status: 'todo', progress_pct: PROGRESS_MIN }
    : { status: 'done', progress_pct: PROGRESS_MAX };
}

export interface ComputedProgress {
  /** Unrounded value; parents average these, not the rounded ones. */
  exact: number;
  /** Integer shown and stored. */
  progress_pct: number;
  status: GoalStatus;
  /** True when the value comes from children; direct input is locked. */
  derived: boolean;
  childCount: number;
}

export interface ComputeProgressOptions {
  /**
   * Slots under one parent. Empty slots count as 0% (PRD 4.4-3).
   * A parent with more children than slots divides by its child count.
   */
  slotCount?: number;
  /**
   * `slots` (default): a parent averages its child slots. `items`: it averages
   * all action goals below it, so a plan of three items reaches 100%. Use
   * `progressOptionsFor(board)`; the database decides the same way.
   */
  countBy?: 'slots' | 'items';
}

/** Plans with a start day count their items; older ones keep eight slots. */
export function progressOptionsFor(board: {
  period_start?: string | null;
}): Pick<ComputeProgressOptions, 'countBy'> {
  return { countBy: board.period_start ? 'items' : 'slots' };
}

/**
 * Computes progress for every goal of a tree, at any depth.
 * A goal without children keeps its own value; a goal with at least one
 * child gets the average of its child slots.
 */
export function computeProgress<T extends GoalLike>(
  tree: GoalTree<T>,
  options: ComputeProgressOptions = {},
): Map<string, ComputedProgress> {
  const slotCount = options.slotCount ?? GOAL_CHILD_SLOT_COUNT;
  if (!Number.isInteger(slotCount) || slotCount < 1) {
    throw new RangeError(`slotCount must be a positive integer: ${slotCount}`);
  }
  const result = new Map<string, ComputedProgress>();

  /** Sum and number of the action goals without children below a goal. */
  const itemsUnder = (node: T): { sum: number; count: number } => {
    const total = { sum: 0, count: 0 };
    for (const child of tree.childrenOf(node.id)) {
      if (tree.childrenOf(child.id).length > 0) {
        const below = itemsUnder(child);
        total.sum += below.sum;
        total.count += below.count;
      } else if (child.level === 'action') {
        total.sum += result.get(child.id)!.exact;
        total.count += 1;
      }
    }
    return total;
  };

  const visit = (node: T): ComputedProgress => {
    const children = tree.childrenOf(node.id);
    let computed: ComputedProgress;
    if (children.length === 0) {
      const own = normalizeProgress({ status: node.status, progress_pct: node.progress_pct });
      computed = {
        exact: own.progress_pct,
        progress_pct: own.progress_pct,
        status: own.status,
        derived: false,
        childCount: 0,
      };
    } else {
      let sum = 0;
      for (const child of children) sum += visit(child).exact;
      let exact = sum / Math.max(slotCount, children.length);
      if (options.countBy === 'items') {
        const items = itemsUnder(node);
        exact = items.count === 0 ? 0 : items.sum / items.count;
      }
      const progress_pct = clampPct(exact);
      computed = {
        exact,
        progress_pct,
        status: statusForPct(progress_pct),
        derived: true,
        childCount: children.length,
      };
    }
    result.set(node.id, computed);
    return computed;
  };

  for (const root of tree.roots) visit(root);
  return result;
}

/** Direct input is allowed only for goals without children (PRD 4.4-2, 4.4-3). */
export function canEditProgressDirectly<T extends GoalLike>(
  tree: GoalTree<T>,
  goalId: string,
): boolean {
  return tree.get(goalId) !== undefined && tree.childrenOf(goalId).length === 0;
}
