'use client';

import {
  createBoardsApi,
  createRendererRegistry,
  type BoardProjection,
  type BoardSquare,
  type BoardsApi,
} from '@blueprint/client';
import { mandalartProjector } from '@blueprint/core';
import { useMemo, type ComponentType } from 'react';
import { MandalartView } from '../components/mandalart-view';
import { getSupabase } from './supabase';

/** What every view component on the web receives. */
export interface ViewProps {
  projection: BoardProjection;
  /** The area being edited (0-8, 4 = the core block); null shows the whole board. */
  focus: number | null;
  onFocus(position: number | null): void;
  onSquare(square: BoardSquare): void;
}

/**
 * The web's view renderers. Mandalart is View #1; a new view is added by
 * registering its projector and component here (see packages/client
 * `createRendererRegistry`). Views without a renderer show as "Phase 3 예정".
 */
export const viewRegistry = createRendererRegistry<ComponentType<ViewProps>>();
viewRegistry.register({
  viewType: 'mandalart',
  projector: mandalartProjector,
  component: MandalartView,
});

export function useBoardsApi(): BoardsApi | null {
  return useMemo(() => {
    const client = getSupabase();
    return client ? createBoardsApi(client, 'web') : null;
  }, []);
}
