import type { GoalStatus, MindmapViewConfig, TaskListViewConfig } from '@blueprint/shared-types';
import type { GoalLike } from '../goal-graph/tree.js';
import { projectMandalart, type MandalartCell } from '../mandalart/projection.js';
import { normalizeProgress, statusForPct, type ComputeProgressOptions } from '../progress/rules.js';

/** One goal as an outline shows it. The goal is referenced, never copied. */
export interface OutlineItem<T extends GoalLike> {
  goal: T;
  /**
   * Its mandalart slot, whose cell addresses writes. An area below the board and
   * its actions have no cell: those writes go by goal id.
   */
  position_index: number;
  progress_pct: number;
  status: GoalStatus;
  /** True when progress is calculated from children (direct input locked). */
  derived: boolean;
}

export interface OutlineArea<T extends GoalLike> extends OutlineItem<T> {
  /** The area's actions in board order; empty when it has none yet. */
  actions: OutlineItem<T>[];
}

/**
 * 할 일 목록: every area in board order with its actions, empty places skipped.
 * A list has room for more than eight areas, so the ones below the board follow.
 */
export interface TaskListProjection<T extends GoalLike> {
  core: OutlineItem<T> | null;
  areas: OutlineArea<T>[];
  /** Board achievement, the same number as on the mandalart. */
  achievement_pct: number;
  /** Actions on the board, and how many of them are done. */
  total_actions: number;
  done_actions: number;
  /** Goals that have no place on the board (see `projectMandalart`). */
  overflow: T[];
}

export interface MindmapArea<T extends GoalLike> extends OutlineArea<T> {
  /** True for the one area whose actions are drawn. */
  open: boolean;
}

/** 마인드맵: core goal -> areas -> actions, with one area open. */
export interface MindmapProjection<T extends GoalLike> {
  core: OutlineItem<T> | null;
  areas: MindmapArea<T>[];
  /** The open area; null only when the board has no areas. */
  open_area: MindmapArea<T> | null;
  achievement_pct: number;
  overflow: T[];
}

function itemOf<T extends GoalLike>(cell: MandalartCell<T>): OutlineItem<T> | null {
  if (!cell.goal) return null;
  const { goal, position_index, progress_pct, status, derived } = cell;
  return { goal, position_index, progress_pct, status, derived };
}

/**
 * Projects through the mandalart, so order and numbers are the same in every
 * format, then drops the empty places.
 */
function outline<T extends GoalLike>(
  nodes: readonly T[],
  config: TaskListViewConfig,
  options: ComputeProgressOptions,
) {
  const projection = projectMandalart(nodes, config, options);
  const listed = new Set(projection.more_areas.flatMap(({ goal, actions }) => [goal, ...actions]));
  return {
    core: itemOf(projection.core),
    areas: [
      ...projection.areas.flatMap((area): OutlineArea<T>[] => {
        const sub = itemOf(area.sub);
        if (!sub) return [];
        return [{ ...sub, actions: area.actions.flatMap((cell) => itemOf(cell) ?? []) }];
      }),
      ...projection.more_areas.map(({ goal, actions, achievement_pct }): OutlineArea<T> => ({
        goal,
        position_index: goal.position_index,
        progress_pct: achievement_pct,
        status: statusForPct(achievement_pct),
        derived: actions.length > 0,
        actions: actions.map((action) => ({
          goal: action,
          position_index: action.position_index,
          ...normalizeProgress(action),
          derived: false,
        })),
      })),
    ],
    achievement_pct: projection.achievement_pct,
    overflow: projection.overflow.filter((goal) => !listed.has(goal)),
  };
}

export function projectTaskList<T extends GoalLike>(
  nodes: readonly T[],
  config: TaskListViewConfig = {},
  options: ComputeProgressOptions = {},
): TaskListProjection<T> {
  const projected = outline(nodes, config, options);
  const actions = projected.areas.flatMap((area) => area.actions);
  return {
    ...projected,
    total_actions: actions.length,
    done_actions: actions.filter((action) => action.status === 'done').length,
  };
}

/** `open_area_id` is a sub goal id; an unknown or missing one opens the first area. */
export function projectMindmap<T extends GoalLike>(
  nodes: readonly T[],
  config: MindmapViewConfig = {},
  options: ComputeProgressOptions = {},
): MindmapProjection<T> {
  const { core, areas, achievement_pct, overflow } = outline(nodes, config, options);
  const openId = (areas.find((area) => area.goal.id === config.open_area_id) ?? areas[0])?.goal.id;
  const branches = areas.map((area) => ({ ...area, open: area.goal.id === openId }));
  return {
    core,
    areas: branches,
    open_area: branches.find((area) => area.open) ?? null,
    achievement_pct,
    overflow,
  };
}
