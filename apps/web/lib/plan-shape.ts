import {
  START_COPY,
  currentRule,
  itemRuleText,
  projectBoard,
  type PlanRead,
} from '@blueprint/client';
import { itemState } from '@blueprint/core';
import type { GoalNode } from '@blueprint/shared-types';
import { isDoing, ruleInput } from './plan-items';

/** One area of a stored plan, wherever it stands. */
export interface PlanArea {
  goal: GoalNode;
  /** In slot order, without the free places. */
  actions: GoalNode[];
  percent: number;
  /** The first free place for a new item; null when full or below the board. */
  freeSlot: number | null;
  /** The cell its items hang on. Null below the board. */
  cellId: string | null;
}

export interface PlanLayout {
  /** Eight places around the centre. */
  areas: (PlanArea | null)[];
  more: PlanArea[];
  percent: number;
  /** The first place without an area. */
  freeSlot: number | null;
}

/** The plan as every shape needs it, counted the way this plan counts. */
export function layoutOf({ detail }: Pick<PlanRead, 'detail'>): PlanLayout {
  const read = projectBoard(detail, 'mandalart');
  if (read.format !== 'mandalart') throw new Error('unexpected shape');
  const { areas, more_areas, achievement_pct } = read.projection;
  return {
    areas: areas.map(({ sub, actions, achievement_pct: percent }): PlanArea | null => {
      if (!sub.goal) return null;
      const { id } = sub.goal;
      return {
        goal: sub.goal,
        actions: actions.flatMap(({ goal }) => (goal ? [goal] : [])),
        percent,
        freeSlot: actions.find(({ goal }) => !goal)?.position_index ?? null,
        cellId: detail.cells.find((cell) => cell.goal_node_id === id)?.id ?? null,
      };
    }),
    more: more_areas.map(({ goal, actions, achievement_pct: percent }) => ({
      goal,
      actions,
      percent,
      freeSlot: null,
      cellId: null,
    })),
    percent: achievement_pct,
    freeSlot: areas.find(({ sub }) => !sub.goal)?.position_index ?? null,
  };
}

export const allAreas = ({ areas, more }: PlanLayout): PlanArea[] => [
  ...areas.filter((area) => area !== null),
  ...more,
];

/** The small line under an item of a stored plan. */
export function goalRuleText({ habits, home }: PlanRead, goal: GoalNode): string {
  const rule = currentRule(habits.rules, goal.id, home.day);
  return itemRuleText({
    repeat: ruleInput(rule),
    time_of_day: goal.time_of_day ?? 'any',
    due_date: goal.target_date,
  });
}

/** What stands at the right of an item in the list and in an area. */
export function goalSide(plan: PlanRead, goal: GoalNode): { side: string | null; zero: boolean } {
  if (!isDoing(plan, goal)) return { side: null, zero: true };
  return { side: START_COPY.common.percent(goal.progress_pct), zero: goal.progress_pct === 0 };
}

/** What is being done, the furthest first, and what is finished. */
export function progressOf(plan: PlanRead, layout: PlanLayout) {
  const items = allAreas(layout).flatMap(({ goal: area, actions }) =>
    actions.filter((goal) => isDoing(plan, goal)).map((goal) => ({ goal, area: area.title })),
  );
  const finished = (goal: GoalNode) => itemState(goal) === 'done';
  return {
    doing: items
      .filter(({ goal }) => !finished(goal))
      .sort((a, b) => b.goal.progress_pct - a.goal.progress_pct),
    finished: items.filter(({ goal }) => finished(goal)),
  };
}
