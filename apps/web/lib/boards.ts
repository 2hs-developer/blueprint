'use client';

import {
  createBoardsApi,
  createHabitsApi,
  createRendererRegistry,
  createTodayApi,
  type BoardProjection,
  type BoardSquare,
  type BoardsApi,
  type HabitsApi,
  type TodayApi,
} from '@blueprint/client';
import { mandalartProjector, type HabitDay } from '@blueprint/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useMemo, type ComponentType } from 'react';
import { MandalartView } from '../components/mandalart-view';
import { getSupabase } from './supabase';

/** What every view component on the web receives. */
export interface ViewProps {
  projection: BoardProjection;
  /** The area being shown (0-8, 4 = the core block); null shows the whole board. */
  focus: number | null;
  onFocus(position: number | null): void;
  /** Opens a goal, or adds one in an empty square. */
  onSquare(square: BoardSquare): void;
  /** Today's state of the goals that repeat, by goal id. */
  habits: ReadonlyMap<string, HabitDay>;
  /** Goals just checked or unchecked whose save is still on its way. */
  pending: ReadonlyMap<string, boolean>;
  /** The round check button of a goal. */
  onToggle(square: BoardSquare, done: boolean): void;
}

/**
 * The web's view renderers. Mandalart is View #1; a new view is added by
 * registering its projector and component here (see packages/client
 * `createRendererRegistry`).
 */
export const viewRegistry = createRendererRegistry<ComponentType<ViewProps>>();
viewRegistry.register({
  viewType: 'mandalart',
  projector: mandalartProjector,
  component: MandalartView,
});

export interface PlanApis {
  client: SupabaseClient;
  boards: BoardsApi;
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
    return { client, boards, habits, today: createTodayApi(client, boards, habits) };
  }, []);
}
