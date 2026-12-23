import type { GoalLevel, GoalNode, GoalStatus } from '@blueprint/shared-types';

export const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const NOW = '2027-01-01T09:00:00+09:00';

let sequence = 0;
export function resetIds(): void {
  sequence = 0;
}

export function goal(
  level: GoalLevel,
  parent: GoalNode | null,
  overrides: Partial<GoalNode> = {},
): GoalNode {
  sequence += 1;
  const progress_pct = overrides.progress_pct ?? 0;
  const status: GoalStatus =
    overrides.status ??
    (progress_pct === 100 ? 'done' : progress_pct === 0 ? 'todo' : 'in_progress');
  return {
    id: uuid(sequence),
    user_id: uuid(900001),
    board_id: uuid(900002),
    parent_goal_id: parent?.id ?? null,
    level,
    title: `${level} ${sequence}`,
    memo: null,
    target_date: null,
    period: null,
    color: null,
    position_index: sequence,
    created_at: NOW,
    updated_at: NOW,
    updated_by: 'user',
    ...overrides,
    status,
    progress_pct,
  };
}

export interface BoardFixture {
  core: GoalNode;
  subs: GoalNode[];
  /** actions[i] belongs to subs[i]. */
  actions: GoalNode[][];
  nodes: GoalNode[];
}

/**
 * Builds a board with `subCount` sub goals; `actionCounts[i]` actions under
 * sub goal i (default 8). `pct(subIndex, actionIndex)` gives leaf progress.
 */
export function board(
  subCount = 8,
  actionCounts: number[] = [],
  pct: (subIndex: number, actionIndex: number) => number = () => 0,
): BoardFixture {
  const core = goal('core', null);
  const subs: GoalNode[] = [];
  const actions: GoalNode[][] = [];
  for (let s = 0; s < subCount; s += 1) {
    const sub = goal('sub', core);
    subs.push(sub);
    const count = actionCounts[s] ?? 8;
    actions.push(
      Array.from({ length: count }, (_, a) => goal('action', sub, { progress_pct: pct(s, a) })),
    );
  }
  return { core, subs, actions, nodes: [core, ...subs, ...actions.flat()] };
}

export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
}
