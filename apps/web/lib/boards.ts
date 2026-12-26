'use client';

import {
  createBoardsApi,
  createHabitsApi,
  createPlanFormatsApi,
  createRendererRegistry,
  createTodayApi,
  type BoardProjection,
  type BoardSquare,
  type BoardsApi,
  type HabitsApi,
  type PlanFormatsApi,
  type TodayApi,
} from '@blueprint/client';
import {
  mandalartProjector,
  mindmapProjector,
  taskListProjector,
  type HabitDay,
} from '@blueprint/core';
import type { GoalNode } from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useMemo, type ComponentType } from 'react';
import { MandalartView } from '../components/mandalart-view';
import { MindmapView } from '../components/mindmap-view';
import { TaskListView } from '../components/task-list-view';
import { getSupabase } from './supabase';

/** What every view component on the web receives to draw a whole board. */
export interface ViewProps<TLayout = unknown> {
  /** Made by the view's own projector (`ViewRenderer.projector`). */
  layout: TLayout;
  /** The 73 squares, whatever the format: where free places are. */
  board: BoardProjection;
  /** Opens the screen of one area (its square, 0-8 without 4). */
  onFocus(position: number): void;
  /** Mind map: the area whose actions are shown; null for the first one. */
  openAreaId: string | null;
  onOpenArea(goalId: string): void;
  onGoal(goal: GoalNode): void;
  /** Writes a new goal in an empty square. */
  onEmpty(square: BoardSquare): void;
  /** Today's state of the goals that repeat, by goal id. */
  habits: ReadonlyMap<string, HabitDay>;
  /** Goals just checked or unchecked whose save is still on its way. */
  pending: ReadonlyMap<string, boolean>;
  /** The round check button of a goal. */
  onToggle(goal: GoalNode, done: boolean): void;
}

/**
 * The web's view renderers, the three formats of D-48. A new view is added by
 * registering its projector and component here (see packages/client
 * `createRendererRegistry`).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the layout differs per view
export const viewRegistry = createRendererRegistry<ComponentType<ViewProps<any>>>();
viewRegistry.register({
  viewType: 'mandalart',
  projector: mandalartProjector,
  component: MandalartView,
});
viewRegistry.register({
  viewType: 'task_list',
  projector: taskListProjector,
  component: TaskListView,
});
viewRegistry.register({
  viewType: 'mindmap',
  projector: mindmapProjector,
  component: MindmapView,
});

export interface PlanApis {
  client: SupabaseClient;
  boards: BoardsApi;
  formats: PlanFormatsApi;
  habits: HabitsApi;
  today: TodayApi;
}

/** Data access for boards, habits and the home; null when not configured. */
export function usePlanApis(): PlanApis | null {
  return useMemo(() => {
    const client = getSupabase();
    if (!client) return null;
    const boards = createBoardsApi(client, 'web');
    const habits = createHabitsApi(client, 'web');
    return {
      client,
      boards,
      formats: createPlanFormatsApi(client),
      habits,
      today: createTodayApi(client, boards, habits),
    };
  }, []);
}
