import { createDefaultViewRegistry, type ViewProjector } from '@blueprint/core';
import { ViewTypeSchema, type ViewType } from '@blueprint/shared-types';
import { PLAN_FORMAT_LABELS } from './plan-formats.js';

/** User-facing name and one-line description of each view (format). */
export const VIEW_LABELS: Record<ViewType, { name: string; description: string }> = {
  mandalart: { name: '만다라트', description: '여러 영역을 한눈에 펼쳐 보기 좋아요 (9×9)' },
  quarterly_roadmap: { name: '분기 로드맵', description: '분기별로 무엇을 할지 순서대로 봐요' },
  monthly_roadmap: { name: '월간 로드맵', description: '달마다 할 일을 이어서 봐요' },
  okr: { name: 'OKR', description: '목표와 핵심 결과로 정리해요' },
  eisenhower: { name: '아이젠하워', description: '급한 일과 중요한 일을 나눠 봐요' },
  routine_table: { name: '루틴 표', description: '매일·매주 반복하는 일을 표로 봐요' },
  mindmap: PLAN_FORMAT_LABELS.mindmap,
  task_list: PLAN_FORMAT_LABELS.task_list,
};

/**
 * A view renderer: how one `view_type` turns the Goal Graph into a screen.
 * `projector` (packages/core) computes the layout; `component` draws it.
 * `TComponent` is the platform's component type (React DOM or React Native).
 */
export interface ViewRenderer<TComponent> {
  readonly viewType: ViewType;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- config and output differ per view
  readonly projector: ViewProjector<any, any>;
  readonly component: TComponent;
}

export interface ViewCatalogEntry {
  viewType: ViewType;
  name: string;
  description: string;
  /** False until a renderer is registered (Phase 3 views). */
  available: boolean;
}

export interface RendererRegistry<TComponent> {
  register(renderer: ViewRenderer<TComponent>): void;
  get(viewType: ViewType): ViewRenderer<TComponent> | undefined;
  /** Every known view in display order, with whether it can be shown yet. */
  catalog(): ViewCatalogEntry[];
}

/**
 * The registration point for views. To add a view: write its projector in
 * packages/core, a component per platform, and `register` them. No Goal
 * Graph data is copied or migrated; a board only gains a `board_views` row.
 */
export function createRendererRegistry<TComponent>(): RendererRegistry<TComponent> {
  const renderers = new Map<ViewType, ViewRenderer<TComponent>>();
  const projectors = createDefaultViewRegistry();
  return {
    register(renderer) {
      if (renderers.has(renderer.viewType)) {
        throw new Error(`renderer already registered: ${renderer.viewType}`);
      }
      if (renderer.projector.viewType !== renderer.viewType) {
        throw new Error(`projector does not match view: ${renderer.viewType}`);
      }
      if (!projectors.has(renderer.viewType)) projectors.register(renderer.projector);
      renderers.set(renderer.viewType, renderer);
    },
    get: (viewType) => renderers.get(viewType),
    catalog: () =>
      ViewTypeSchema.options.map((viewType) => ({
        viewType,
        ...VIEW_LABELS[viewType],
        available: renderers.has(viewType),
      })),
  };
}
