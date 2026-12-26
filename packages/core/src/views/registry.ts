import {
  MandalartViewConfigSchema,
  MindmapViewConfigSchema,
  TaskListViewConfigSchema,
  ViewTypeSchema,
  type BoardView,
  type MandalartViewConfig,
  type MindmapViewConfig,
  type TaskListViewConfig,
  type ViewType,
} from '@blueprint/shared-types';
import type { GoalLike } from '../goal-graph/tree.js';
import type { ComputeProgressOptions } from '../progress/rules.js';
import { projectMandalart, type MandalartProjection } from '../mandalart/projection.js';
import {
  projectMindmap,
  projectTaskList,
  type MindmapProjection,
  type TaskListProjection,
} from './outline.js';

/**
 * A view turns the Goal Graph plus its own config into something to render.
 * It never owns or changes goal data. UI layers wrap a projector in a
 * `ViewRenderer` component; new views register here.
 */
export interface ViewProjector<TConfig, TOutput> {
  readonly viewType: ViewType;
  /** Validates `board_views.config` for this view. */
  parseConfig(config: unknown): TConfig;
  project<T extends GoalLike>(
    nodes: readonly T[],
    config: TConfig,
    options?: ComputeProgressOptions,
  ): TOutput;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyProjector = ViewProjector<any, any>;

export interface ViewRegistry {
  register(projector: AnyProjector): void;
  get(viewType: ViewType): AnyProjector | undefined;
  has(viewType: ViewType): boolean;
  /** View types with an implementation. */
  implemented(): ViewType[];
  /** Every known view type with whether it is implemented (format picker). */
  catalog(): { viewType: ViewType; implemented: boolean }[];
}

export function createViewRegistry(): ViewRegistry {
  const projectors = new Map<ViewType, AnyProjector>();
  return {
    register(projector) {
      if (projectors.has(projector.viewType)) {
        throw new Error(`view already registered: ${projector.viewType}`);
      }
      projectors.set(projector.viewType, projector);
    },
    get: (viewType) => projectors.get(viewType),
    has: (viewType) => projectors.has(viewType),
    implemented: () => [...projectors.keys()],
    catalog: () =>
      ViewTypeSchema.options.map((viewType) => ({
        viewType,
        implemented: projectors.has(viewType),
      })),
  };
}

/** View #1. */
export const mandalartProjector: ViewProjector<
  MandalartViewConfig,
  MandalartProjection<GoalLike>
> = {
  viewType: 'mandalart',
  parseConfig: (config) => MandalartViewConfigSchema.parse(config ?? {}),
  project: (nodes, config, options) =>
    projectMandalart(nodes, config, options) as unknown as MandalartProjection<GoalLike>,
};

/** Areas in board order, each with its actions (D-48). */
export const taskListProjector: ViewProjector<TaskListViewConfig, TaskListProjection<GoalLike>> = {
  viewType: 'task_list',
  parseConfig: (config) => TaskListViewConfigSchema.parse(config ?? {}),
  project: (nodes, config, options) =>
    projectTaskList(nodes, config, options) as unknown as TaskListProjection<GoalLike>,
};

/** Core goal, areas and the actions of the open area (D-48). */
export const mindmapProjector: ViewProjector<MindmapViewConfig, MindmapProjection<GoalLike>> = {
  viewType: 'mindmap',
  parseConfig: (config) => MindmapViewConfigSchema.parse(config ?? {}),
  project: (nodes, config, options) =>
    projectMindmap(nodes, config, options) as unknown as MindmapProjection<GoalLike>,
};

/** Registry with the implemented views: the three formats of D-48. */
export function createDefaultViewRegistry(): ViewRegistry {
  const registry = createViewRegistry();
  registry.register(mandalartProjector);
  registry.register(taskListProjector);
  registry.register(mindmapProjector);
  return registry;
}

// ---------------------------------------------------------------------------
// Switching views — only `board_views` rows change. These helpers do not take
// the Goal Graph at all, so switching cannot move or copy goal data.
// ---------------------------------------------------------------------------

/** The view to show: the requested one, else the default, else the first. */
export function resolveActiveView(
  views: readonly BoardView[],
  viewId?: string | null,
): BoardView | undefined {
  return (
    views.find((view) => view.id === viewId) ?? views.find((view) => view.is_default) ?? views[0]
  );
}

/** Adds a view row. If it is the default, the others stop being default. */
export function addBoardView(views: readonly BoardView[], view: BoardView): BoardView[] {
  if (views.some((existing) => existing.id === view.id)) {
    throw new Error(`view already exists: ${view.id}`);
  }
  const isDefault = view.is_default || views.length === 0;
  const others = isDefault
    ? views.map((existing) => (existing.is_default ? { ...existing, is_default: false } : existing))
    : [...views];
  return [...others, { ...view, is_default: isDefault }];
}

/** Makes one existing view the default. */
export function setDefaultView(views: readonly BoardView[], viewId: string): BoardView[] {
  if (!views.some((view) => view.id === viewId)) throw new Error(`unknown view: ${viewId}`);
  return views.map((view) =>
    view.is_default === (view.id === viewId) ? view : { ...view, is_default: view.id === viewId },
  );
}
