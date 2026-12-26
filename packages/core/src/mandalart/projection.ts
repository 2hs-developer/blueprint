import {
  BELOW_BOARD_POSITION,
  MANDALART_CENTER_POSITION,
  MANDALART_SLOT_POSITIONS,
  MANDALART_TOTAL_CELLS,
  type GoalLevel,
  type GoalStatus,
  type MandalartViewConfig,
} from '@blueprint/shared-types';
import { buildGoalTree, GoalGraphError, type GoalLike, type GoalTree } from '../goal-graph/tree.js';
import {
  computeProgress,
  type ComputedProgress,
  type ComputeProgressOptions,
} from '../progress/rules.js';
import {
  actionCoordinate,
  coreCoordinate,
  isSlotPosition,
  subCoordinate,
  type GridCoordinate,
} from './grid.js';

/** One of the 73 cells of a mandalart board. `goal` is null for an empty cell. */
export interface MandalartCell<T extends GoalLike> {
  level: GoalLevel;
  /** Position inside its 3x3 block: 4 for the core goal, a slot otherwise. */
  position_index: number;
  /** Slot of the parent sub goal; null for the core goal and sub goals. */
  parent_position: number | null;
  /** Square in the 9x9 grid. Sub goals use their square in the center block. */
  coordinate: GridCoordinate;
  goal: T | null;
  progress_pct: number;
  status: GoalStatus;
  /** True when progress is calculated from children (direct input locked). */
  derived: boolean;
}

export interface MandalartArea<T extends GoalLike> {
  position_index: number;
  sub: MandalartCell<T>;
  /** Eight action cells in slot order. */
  actions: MandalartCell<T>[];
  /** Area achievement: the sub goal's progress. */
  achievement_pct: number;
}

/** An area without a place around the center, listed below the board. */
export interface MandalartMoreArea<T extends GoalLike> {
  goal: T;
  actions: T[];
  achievement_pct: number;
}

export interface MandalartProjection<T extends GoalLike> {
  core: MandalartCell<T>;
  /** Eight areas in slot order (0, 1, 2, 3, 5, 6, 7, 8). */
  areas: MandalartArea<T>[];
  /** All 73 cells: core, then each area's sub goal followed by its actions. */
  cells: MandalartCell<T>[];
  /** Board achievement: the core goal's progress. */
  achievement_pct: number;
  filled_cells: number;
  total_cells: number;
  /** Goals that do not fit the 73 cells (extra siblings, deeper levels, extra roots). */
  overflow: T[];
  /** The areas among `overflow`, with what is in them. Their items count like any other. */
  more_areas: MandalartMoreArea<T>[];
}

/**
 * Puts siblings into the eight slots of a 3x3 block.
 * A valid, unused placement from the view config wins; the rest fill the
 * remaining slots in sibling order. Siblings beyond eight overflow, and so does
 * an area put below the board (`BELOW_BOARD_POSITION`): it has no cell, so it
 * stays there also when a slot becomes free later.
 */
export function assignSlots<T extends GoalLike>(
  siblings: readonly T[],
  placements: Readonly<Record<string, number>> = {},
): { slots: Map<number, T>; overflow: T[] } {
  const slots = new Map<number, T>();
  const unplaced: T[] = [];
  const overflow: T[] = [];
  for (const goal of siblings) {
    const wanted = placements[goal.id];
    if (goal.position_index >= BELOW_BOARD_POSITION) {
      overflow.push(goal);
      continue;
    }
    if (wanted !== undefined && isSlotPosition(wanted) && !slots.has(wanted)) {
      slots.set(wanted, goal);
    } else {
      unplaced.push(goal);
    }
  }
  const free = MANDALART_SLOT_POSITIONS.filter((position) => !slots.has(position));
  unplaced.forEach((goal, index) => {
    const position = free[index];
    if (position === undefined) overflow.push(goal);
    else slots.set(position, goal);
  });
  return { slots, overflow };
}

function collectDescendants<T extends GoalLike>(tree: GoalTree<T>, goal: T, into: T[]): void {
  for (const child of tree.childrenOf(goal.id)) {
    into.push(child);
    collectDescendants(tree, child, into);
  }
}

/**
 * Projects a board's Goal Graph onto the mandalart 9x9 (73 cells).
 *
 * Pure: goals are referenced, never copied or changed, so adding or switching
 * a view moves no Goal Graph data. Layout comes only from the view config.
 * Pass `progressOptionsFor(board)` so the numbers match the database.
 */
export function projectMandalart<T extends GoalLike>(
  nodes: readonly T[],
  config: MandalartViewConfig = {},
  options: ComputeProgressOptions = {},
): MandalartProjection<T> {
  const tree = buildGoalTree(nodes);
  const progress = computeProgress(tree, options);
  const placements = config.placements ?? {};
  const overflow: T[] = [];

  const coreGoals = tree.roots.filter((goal) => goal.level === 'core');
  if (coreGoals.length > 1) {
    throw new GoalGraphError('a mandalart board has exactly one core goal');
  }
  const coreGoal = coreGoals[0] ?? null;
  for (const root of tree.roots) {
    if (root === coreGoal) continue;
    overflow.push(root);
    collectDescendants(tree, root, overflow);
  }

  const makeCell = (
    level: GoalLevel,
    position_index: number,
    parent_position: number | null,
    coordinate: GridCoordinate,
    goal: T | null,
  ): MandalartCell<T> => {
    const computed: ComputedProgress | undefined = goal ? progress.get(goal.id) : undefined;
    return {
      level,
      position_index,
      parent_position,
      coordinate,
      goal,
      progress_pct: computed?.progress_pct ?? 0,
      status: computed?.status ?? 'todo',
      derived: computed?.derived ?? false,
    };
  };

  const core = makeCell('core', MANDALART_CENTER_POSITION, null, coreCoordinate(), coreGoal);
  const subSlots = assignSlots(coreGoal ? tree.childrenOf(coreGoal.id) : [], placements);
  for (const extra of subSlots.overflow) {
    overflow.push(extra);
    collectDescendants(tree, extra, overflow);
  }

  const areas: MandalartArea<T>[] = MANDALART_SLOT_POSITIONS.map((subPosition) => {
    const subGoal = subSlots.slots.get(subPosition) ?? null;
    const sub = makeCell('sub', subPosition, null, subCoordinate(subPosition), subGoal);
    const actionSlots = assignSlots(subGoal ? tree.childrenOf(subGoal.id) : [], placements);
    overflow.push(...actionSlots.overflow);
    const actions = MANDALART_SLOT_POSITIONS.map((actionPosition) => {
      const actionGoal = actionSlots.slots.get(actionPosition) ?? null;
      // The mandalart shows three levels; anything deeper stays in the graph only.
      if (actionGoal) collectDescendants(tree, actionGoal, overflow);
      return makeCell(
        'action',
        actionPosition,
        subPosition,
        actionCoordinate(subPosition, actionPosition),
        actionGoal,
      );
    });
    return { position_index: subPosition, sub, actions, achievement_pct: sub.progress_pct };
  });

  const cells = [core, ...areas.flatMap((area) => [area.sub, ...area.actions])];
  return {
    core,
    areas,
    cells,
    achievement_pct: core.progress_pct,
    filled_cells: cells.filter((cell) => cell.goal !== null).length,
    total_cells: MANDALART_TOTAL_CELLS,
    overflow,
    more_areas: subSlots.overflow
      .filter((goal) => goal.level === 'sub')
      .map((goal) => ({
        goal,
        actions: [...tree.childrenOf(goal.id)],
        achievement_pct: progress.get(goal.id)!.progress_pct,
      })),
  };
}

/** Finds a cell by the address used in `upsert_cell` (level, parent slot, slot). */
export function findMandalartCell<T extends GoalLike>(
  projection: MandalartProjection<T>,
  level: GoalLevel,
  position_index: number,
  parent_position: number | null = null,
): MandalartCell<T> | undefined {
  if (level === 'core') {
    return position_index === MANDALART_CENTER_POSITION ? projection.core : undefined;
  }
  if (level === 'sub') {
    return projection.areas.find((area) => area.position_index === position_index)?.sub;
  }
  return projection.areas
    .find((area) => area.position_index === parent_position)
    ?.actions.find((cell) => cell.position_index === position_index);
}

/** The 3x3 focus view of one area: the sub goal at the center of its actions. */
export function focusBlock<T extends GoalLike>(
  projection: MandalartProjection<T>,
  subPosition: number,
): (MandalartCell<T> | undefined)[] {
  const area = projection.areas.find((candidate) => candidate.position_index === subPosition);
  if (!area) throw new RangeError(`no area at position ${subPosition}`);
  return Array.from({ length: 9 }, (_, inner) =>
    inner === MANDALART_CENTER_POSITION
      ? area.sub
      : area.actions.find((cell) => cell.position_index === inner),
  );
}

/**
 * Builds the mandalart layout from stored `cells` rows: goal id -> slot.
 * In the database the slot of a goal lives in `cells.position_index`.
 */
export function placementsFromCells(
  cells: readonly { goal_node_id: string; position_index: number }[],
): MandalartViewConfig {
  const placements: Record<string, number> = {};
  for (const cell of cells) placements[cell.goal_node_id] = cell.position_index;
  return { placements };
}
