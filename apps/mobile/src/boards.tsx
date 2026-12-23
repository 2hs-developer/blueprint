import { createBoardsApi, createRendererRegistry, type BoardsApi } from '@blueprint/client';
import { mandalartProjector } from '@blueprint/core';
import { useMemo, type ComponentType } from 'react';
import { getSupabase } from './lib/supabase';
import { MandalartView, type MandalartViewProps } from './mandalart-view';

/** Board data access for the app. Null when the server is not configured. */
export function useBoardsApi(): BoardsApi | null {
  return useMemo(() => {
    const client = getSupabase();
    return client ? createBoardsApi(client, 'app') : null;
  }, []);
}

/**
 * The app's view renderers. Phase 1 registers the mandalart only; the other
 * view types appear in `catalog()` as unavailable ("Phase 3 예정").
 */
export const registry = createRendererRegistry<ComponentType<MandalartViewProps>>();

registry.register({
  viewType: 'mandalart',
  projector: mandalartProjector,
  component: MandalartView,
});
