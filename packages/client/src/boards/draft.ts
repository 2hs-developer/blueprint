import { repeatFromTitle } from '@blueprint/core';
import { GenerateBoardDraftResultSchema, type DraftFallbackReason } from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../account/errors.js';
import { newChangeId } from '../change-id.js';
import type { BoardsApi, NewBoardRepeat } from './api.js';
import { startTimer, stopTimer } from '../timers.js';
import { deviceClock } from '../today/model.js';
import { TITLE_LIMITS, planFromInput, type PlanToCreate } from './model.js';

export const DRAFT_FUNCTION = 'generate-board-draft';

export interface StartedPlan {
  boardId: string;
  /** True when the AI filled in sub goals and actions. */
  drafted: boolean;
  reason?: DraftFallbackReason;
}

/** What to tell the user when the board starts empty (S-02 state table). */
export const DRAFT_FALLBACK_MESSAGES: Record<DraftFallbackReason, string> = {
  not_configured: '빈 계획으로 시작했어요. 영역을 눌러 직접 채워 보세요.',
  rate_limited: '오늘 쓸 수 있는 AI 초안을 모두 썼어요. 빈 계획으로 시작했어요.',
  timeout: 'AI 초안이 오래 걸려 빈 계획으로 시작했어요. 직접 채워 보세요.',
  provider_error: 'AI 초안을 만들지 못해 빈 계획으로 시작했어요. 직접 채워 보세요.',
  invalid_output: 'AI 초안을 만들지 못해 빈 계획으로 시작했어요. 직접 채워 보세요.',
};

/** The client stops waiting for a draft after this long. */
export const DRAFT_TIMEOUT_MS = 30_000;

/** A draft to look at before anything is saved, or why there is none. */
export type PlanDraft =
  { ok: true; plan: PlanToCreate } | { ok: false; reason: DraftFallbackReason };

/**
 * Step 1 of a new plan: asks the in-app AI for sub goals and actions. Creates
 * nothing and never throws; any failure (not deployed, offline, limit,
 * timeout, bad answer) comes back as a reason.
 */
export async function draftPlan(
  client: SupabaseClient,
  text: string,
  year: number,
  options: { timeoutMs?: number } = {},
): Promise<PlanDraft> {
  const blank = planFromInput(text, year);
  const prompt = blank.memo ?? blank.core_goal;
  let timer: unknown;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = startTimer(() => resolve('timeout'), options.timeoutMs ?? DRAFT_TIMEOUT_MS);
  });
  try {
    const answer = await Promise.race([
      client.functions.invoke(DRAFT_FUNCTION, { body: { prompt, year } }),
      timeout,
    ]);
    if (answer === 'timeout') return { ok: false, reason: 'timeout' };
    const result = answer.error ? null : GenerateBoardDraftResultSchema.safeParse(answer.data);
    if (!result?.success) return { ok: false, reason: 'provider_error' };
    if (!result.data.draft) return { ok: false, reason: result.data.reason };
    const { core_goal, sub_goals } = result.data.draft;
    const better = core_goal.length <= TITLE_LIMITS.core ? core_goal : blank.core_goal;
    return {
      ok: true,
      plan: {
        ...blank,
        title: better.length <= TITLE_LIMITS.board ? better : blank.title,
        core_goal: better,
        // The user's own words stay with the plan when the AI rephrased them.
        memo: better === prompt ? null : prompt,
        sub_goals: sub_goals ?? [],
      },
    };
  } catch {
    return { ok: false, reason: 'provider_error' };
  } finally {
    stopTimer(timer);
  }
}

/**
 * The repeats the action titles of a draft state (D-50). Without them one tap
 * finishes "매일 스트레칭하기" for good. For a plan that would run longer than a
 * habit can (5 years) there are none, so they never keep a board from being made.
 */
export function repeatsOfPlan(
  plan: Pick<PlanToCreate, 'year' | 'sub_goals'>,
  today: string,
): NewBoardRepeat[] {
  if (plan.year - Number(today.slice(0, 4)) > 4) return [];
  return (plan.sub_goals ?? []).flatMap(({ actions }, sub) =>
    (actions ?? []).flatMap((title, action) => {
      const rule = repeatFromTitle(title);
      return rule ? [{ sub, action, rule }] : [];
    }),
  );
}

/**
 * Step 2: creates the board, drafted or blank. Returns its id. Drafted
 * actions that say how often they repeat are habits from `today` on (default:
 * the date on this device); board and repeats are saved together.
 *
 * Throws `plan_text_not_saved` when the board was made but the memo with the
 * person's own words was not saved. Whatever it throws, call it again with
 * the same plan: thanks to `change_id` that finds the board already made
 * instead of making another.
 */
export async function createPlan(
  api: BoardsApi,
  plan: PlanToCreate,
  today: string = deviceClock().today,
): Promise<string> {
  const { memo, change_id, ...input } = plan;
  const boardId = await api.createBoard(input, {
    changeId: change_id,
    repeats: { from: today, list: repeatsOfPlan(plan, today) },
  });
  if (memo) {
    try {
      const detail = await api.getBoard(boardId);
      const core = detail?.cells.find((cell) => cell.level === 'core');
      if (!core) throw new AppError('not_found');
      // Not over a memo saved by an earlier try, which may have been edited.
      if (!core.memo) await api.saveGoal(boardId, core.id, { memo });
    } catch {
      throw new AppError('plan_text_not_saved');
    }
  }
  return boardId;
}

/** What `startPlan` was making when it failed, per data access object. */
const unfinished = new WeakMap<
  BoardsApi,
  { text: string; year: number; plan: PlanToCreate; draft: PlanDraft }
>();

/**
 * Both steps in one go, without a preview. When the draft fails for any
 * reason the board starts with the user's text as the core goal and empty
 * squares (REQ-03). Screens with a preview use `createNewPlanFlow` instead.
 *
 * Throws like `createPlan`. Calling it again with the same text and year goes
 * on with the plan it had, without asking for another draft.
 */
export async function startPlan(
  client: SupabaseClient,
  api: BoardsApi,
  text: string,
  year: number,
): Promise<StartedPlan> {
  let work = unfinished.get(api);
  if (work?.text !== text || work.year !== year) {
    const draft = await draftPlan(client, text, year);
    const plan = draft.ok ? draft.plan : planFromInput(text, year);
    work = { text, year, draft, plan: { ...plan, change_id: newChangeId() } };
    unfinished.set(api, work);
  }
  const boardId = await createPlan(api, work.plan);
  unfinished.delete(api);
  return work.draft.ok
    ? { boardId, drafted: true }
    : { boardId, drafted: false, reason: work.draft.reason };
}
