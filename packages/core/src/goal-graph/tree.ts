import type { GoalNode } from '@blueprint/shared-types';

/** The fields of a goal node that pure logic needs. Extra fields pass through. */
export type GoalLike = Pick<
  GoalNode,
  'id' | 'parent_goal_id' | 'level' | 'title' | 'status' | 'progress_pct' | 'position_index'
> & { created_at?: string };

export class GoalGraphError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoalGraphError';
  }
}

/** Read-only tree over a flat list of goals. Never copies or mutates goals. */
export interface GoalTree<T extends GoalLike> {
  /** Goals without a parent, in sibling order. */
  readonly roots: readonly T[];
  get(id: string): T | undefined;
  /** Children in sibling order: `position_index`, then `created_at`, then `id`. */
  childrenOf(id: string): readonly T[];
  readonly size: number;
}

function compareSiblings(a: GoalLike, b: GoalLike): number {
  if (a.position_index !== b.position_index) return a.position_index - b.position_index;
  const createdA = a.created_at ?? '';
  const createdB = b.created_at ?? '';
  if (createdA !== createdB) return createdA < createdB ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Builds the core -> sub -> action tree (any depth) from goal nodes.
 * Throws on duplicate ids, unknown parents and cycles.
 */
export function buildGoalTree<T extends GoalLike>(nodes: readonly T[]): GoalTree<T> {
  const byId = new Map<string, T>();
  for (const node of nodes) {
    if (byId.has(node.id)) throw new GoalGraphError(`duplicate goal id: ${node.id}`);
    byId.set(node.id, node);
  }

  const children = new Map<string, T[]>();
  const roots: T[] = [];
  for (const node of nodes) {
    if (node.parent_goal_id === null) {
      roots.push(node);
      continue;
    }
    if (!byId.has(node.parent_goal_id)) {
      throw new GoalGraphError(`goal ${node.id} has unknown parent ${node.parent_goal_id}`);
    }
    const siblings = children.get(node.parent_goal_id);
    if (siblings) siblings.push(node);
    else children.set(node.parent_goal_id, [node]);
  }

  // Every node must be reachable from a root; otherwise there is a cycle.
  let reachable = 0;
  const stack = [...roots];
  while (stack.length > 0) {
    const node = stack.pop() as T;
    reachable += 1;
    const next = children.get(node.id);
    if (next) stack.push(...next);
  }
  if (reachable !== nodes.length) throw new GoalGraphError('goal graph contains a cycle');

  roots.sort(compareSiblings);
  for (const siblings of children.values()) siblings.sort(compareSiblings);

  const empty: readonly T[] = Object.freeze([]);
  return {
    roots,
    get: (id) => byId.get(id),
    childrenOf: (id) => children.get(id) ?? empty,
    size: nodes.length,
  };
}
