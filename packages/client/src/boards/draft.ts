import { GenerateBoardDraftResultSchema, type DraftFallbackReason } from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { BoardsApi } from './api.js';
import { planFromInput } from './model.js';

export const DRAFT_FUNCTION = 'generate-board-draft';

export interface StartedPlan {
  boardId: string;
  /** True when the AI filled in sub goals and actions. */
  drafted: boolean;
  reason?: DraftFallbackReason;
}

/** What to tell the user when the board starts empty (S-02 state table). */
export const DRAFT_FALLBACK_MESSAGES: Record<DraftFallbackReason, string> = {
  not_configured: '빈 보드로 시작했어요. 영역을 눌러 직접 채워 보세요.',
  rate_limited: '오늘 쓸 수 있는 AI 초안을 모두 썼어요. 빈 보드로 시작했어요.',
  timeout: 'AI 초안이 오래 걸려 빈 보드로 시작했어요. 직접 채워 보세요.',
  provider_error: 'AI 초안을 만들지 못해 빈 보드로 시작했어요. 직접 채워 보세요.',
  invalid_output: 'AI 초안을 만들지 못해 빈 보드로 시작했어요. 직접 채워 보세요.',
};

/**
 * S-02 "start with this": asks the in-app AI for a draft, then creates the
 * board. The board is always created; when the draft fails for any reason
 * (not deployed, offline function, limit, timeout, bad answer) it starts
 * with the user's text as the core goal and empty squares (REQ-03).
 */
export async function startPlan(
  client: SupabaseClient,
  api: BoardsApi,
  text: string,
  year: number,
): Promise<StartedPlan> {
  const plan = planFromInput(text, year);
  let reason: DraftFallbackReason = 'provider_error';
  try {
    const { data, error } = await client.functions.invoke(DRAFT_FUNCTION, {
      body: { prompt: plan.core_goal, year },
    });
    const result = error ? null : GenerateBoardDraftResultSchema.safeParse(data);
    if (result?.success && result.data.draft) {
      const boardId = await api.createBoard({ ...plan, sub_goals: result.data.draft.sub_goals });
      return { boardId, drafted: true };
    }
    if (result?.success && !result.data.draft) reason = result.data.reason;
  } catch {
    // Fall through: an empty board is still a good start.
  }
  return { boardId: await api.createBoard(plan), drafted: false, reason };
}
