import {
  goalsFromDraft,
  placementsFromCells,
  progressOptionsFor,
  projectMandalart,
  projectMindmap,
  projectTaskList,
  resolveActiveView,
  type ComputeProgressOptions,
  type GoalLike,
  type MandalartProjection,
  type MindmapProjection,
  type TaskListProjection,
} from '@blueprint/core';
import {
  PlanFormatSchema,
  type BoardDraft,
  type GoalNode,
  type MandalartViewConfig,
  type PlanFormat,
} from '@blueprint/shared-types';
import type { BoardDetail } from '../boards/api.js';

/** Names and one-line descriptions of the three formats (D-48). */
export const PLAN_FORMAT_LABELS: Record<PlanFormat, { name: string; description: string }> = {
  mandalart: { name: '9칸 표', description: '영역 8개를 한눈에 봐요' },
  task_list: { name: '할 일 목록', description: '할 일을 쭉 읽어요' },
  mindmap: { name: '마인드맵', description: '목표에서 할 일로 이어 봐요' },
};

/** The formats in the order they are offered. The first is the default. */
export const PLAN_FORMATS = PlanFormatSchema.options.map((format) => ({
  format,
  ...PLAN_FORMAT_LABELS[format],
}));

/** A plan laid out in one format; branch on `format` to draw it. */
export type PlanProjection<T extends GoalLike = GoalLike> =
  | { format: 'mandalart'; projection: MandalartProjection<T> }
  | { format: 'task_list'; projection: TaskListProjection<T> }
  | { format: 'mindmap'; projection: MindmapProjection<T> };

export interface PlanProjectionOptions {
  /** Mindmap only: the sub goal whose actions are shown. Default: the first area. */
  openAreaId?: string;
}

function project<T extends GoalLike>(
  goals: readonly T[],
  format: PlanFormat,
  layout: MandalartViewConfig,
  { openAreaId }: PlanProjectionOptions,
  /** How the plan counts: `progressOptionsFor(board)`. */
  progress: ComputeProgressOptions = {},
): PlanProjection<T> {
  switch (format) {
    case 'mandalart':
      return { format, projection: projectMandalart(goals, layout, progress) };
    case 'task_list':
      return { format, projection: projectTaskList(goals, layout, progress) };
    case 'mindmap':
      return {
        format,
        projection: projectMindmap(goals, { ...layout, open_area_id: openAreaId }, progress),
      };
  }
}

/** The format a board opens in. A view that cannot be drawn yet falls back to 9칸 표. */
export function planFormatOf(detail: Pick<BoardDetail, 'views'>): PlanFormat {
  const parsed = PlanFormatSchema.safeParse(resolveActiveView(detail.views)?.view_type);
  return parsed.success ? parsed.data : 'mandalart';
}

/** Lays out a stored board. Changing the format reads the same goals again. */
export function projectBoard(
  detail: BoardDetail,
  format: PlanFormat = planFormatOf(detail),
  options: PlanProjectionOptions = {},
): PlanProjection<GoalNode> {
  return project(
    detail.goals,
    format,
    placementsFromCells(detail.cells),
    options,
    progressOptionsFor(detail.board),
  );
}

/** Lays out an AI draft that is not stored yet, exactly as its board will look. */
export function projectDraft(
  draft: BoardDraft,
  format: PlanFormat,
  options: PlanProjectionOptions = {},
): PlanProjection {
  return project(goalsFromDraft(draft), format, {}, options);
}
