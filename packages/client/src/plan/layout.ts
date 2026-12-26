import type { GoalNode } from '@blueprint/shared-types';
import { targetOfSquare, type BoardSquare, type SquareTarget } from '../boards/model.js';
import { currentRule } from '../goals/repeat.js';
import type { PlanRead } from '../offline/api.js';
import { START_COPY, itemRuleText } from '../start/copy.js';
import { projectBoard } from '../views/plan-formats.js';
import { isDoing, isFinished, ruleInput } from './today-lines.js';

export type AddTarget = Extract<SquareTarget, { kind: 'add' }>;

/** One area of a stored plan, wherever it stands. */
export interface PlanArea {
  goal: GoalNode;
  /** In slot order, without the free places. */
  actions: GoalNode[];
  percent: number;
  /** Where the next item can be written; null when full or below the board. */
  add: AddTarget | null;
  /** The place of `add` among the area's own. */
  freeSlot: number | null;
  /** The cell its items hang on. Null below the board. */
  cellId: string | null;
}

export interface PlanLayout {
  /** Eight places around the centre. */
  areas: (PlanArea | null)[];
  /** For each of the eight: where an area can be written, if it has none. */
  addArea: (AddTarget | null)[];
  /** Areas the board has no place for. */
  more: PlanArea[];
  core: GoalNode | null;
  percent: number;
  /** The first place without an area. */
  freeSlot: number | null;
}

/** The plan as every shape needs it, counted the way this plan counts. */
export function layoutOf({ detail }: Pick<PlanRead, 'detail'>): PlanLayout {
  const read = projectBoard(detail, 'mandalart');
  if (read.format !== 'mandalart') throw new Error('unexpected shape');
  const { projection } = read;
  const { areas, more_areas, achievement_pct, core } = projection;
  const addTo = (square: BoardSquare | undefined): AddTarget | null => {
    const target = square && targetOfSquare(detail, projection, square);
    return target?.kind === 'add' ? target : null;
  };
  return {
    areas: areas.map(({ sub, actions, achievement_pct: percent }): PlanArea | null => {
      if (!sub.goal) return null;
      const { id } = sub.goal;
      const free = actions.find(({ goal }) => !goal);
      return {
        goal: sub.goal,
        actions: actions.flatMap(({ goal }) => (goal ? [goal] : [])),
        percent,
        add: addTo(free),
        freeSlot: free?.position_index ?? null,
        cellId: detail.cells.find((cell) => cell.goal_node_id === id)?.id ?? null,
      };
    }),
    addArea: areas.map(({ sub }) => (sub.goal ? null : addTo(sub))),
    more: more_areas.map(({ goal, actions, achievement_pct: percent }) => ({
      goal,
      actions,
      percent,
      add: null,
      freeSlot: null,
      cellId: null,
    })),
    core: core.goal,
    percent: achievement_pct,
    freeSlot: areas.find(({ sub }) => !sub.goal)?.position_index ?? null,
  };
}

/** The areas in board order, those below the board last. */
export const allAreas = ({ areas, more }: Pick<PlanLayout, 'areas' | 'more'>): PlanArea[] => [
  ...areas.filter((area) => area !== null),
  ...more,
];

const ruleOfGoal = ({ habits, home }: PlanRead, goal: GoalNode) =>
  ruleInput(currentRule(habits.rules, goal.id, home.starts_on ?? home.day));

/** The small line under an item of a stored plan. */
export const goalRuleText = (plan: PlanRead, goal: GoalNode): string =>
  itemRuleText({
    repeat: ruleOfGoal(plan, goal),
    time_of_day: goal.time_of_day ?? 'any',
    due_date: goal.target_date,
  });

/** What stands at the right of an item in the list: how far, also before the start. */
export function goalSide(plan: PlanRead, goal: GoalNode): { side: string | null; zero: boolean } {
  if (!isDoing(plan, goal)) return { side: null, zero: true };
  return { side: START_COPY.common.percent(goal.progress_pct), zero: goal.progress_pct === 0 };
}

/** What is being done, the furthest first, what is finished, and whether anything waits. */
export function planProgressOf(plan: PlanRead, layout: Pick<PlanLayout, 'areas' | 'more'>) {
  const all = allAreas(layout).flatMap(({ goal: area, actions }) =>
    actions.map((goal) => ({ goal, area: area.title })),
  );
  const items = all.filter(({ goal }) => isDoing(plan, goal));
  return {
    doing: items
      .filter(({ goal }) => !isFinished(goal))
      .sort((a, b) => b.goal.progress_pct - a.goal.progress_pct),
    finished: items.filter(({ goal }) => isFinished(goal)),
    /** "아직 시작하지 않은 일도 함께 셌어요." */
    waiting: items.length < all.length,
  };
}

/** "12일" or "12번" from `PlanRead.check_counts`; null at zero, or when it is not known. */
export function timesOf(
  plan: PlanRead,
  goal: GoalNode,
  counts: ReadonlyMap<string, number> | null | undefined = plan.check_counts,
): string | null {
  const rule = ruleOfGoal(plan, goal);
  const n = counts?.get(goal.id) ?? 0;
  if (!rule || n === 0) return null;
  const daily = rule.kind === 'daily' || (rule.kind === 'weekdays' && rule.weekdays.length === 7);
  return START_COPY.plan.times(n, daily);
}
