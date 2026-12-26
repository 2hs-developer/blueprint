import { checkPlanText } from '@blueprint/core';
import {
  isCurrentTerms,
  MakePlanInputSchema,
  type MakePlanInput,
  type MakePlanResult,
  type PlanDraft,
} from '@blueprint/shared-types';
import type { DraftProvider } from './draft.ts';
import { readPlanAnswer } from './plan-draft.ts';
import { buildPlanPrompt } from './plan-prompt.ts';
import { ProviderLimitError } from './plan-provider.ts';

/** Answer of the database function `plan_make_begin`. */
export type MakeBegin =
  | { result: 'go'; make_id: string; last_ask: boolean }
  | { result: 'ready' | 'making' | 'limited' | 'no_consent' | 'too_many_boards' };

/** What `plan_make_end` is told. */
export type MakeEnd =
  { result: 'ready'; draft: PlanDraft } | { result: 'unclear' | 'failed' | 'limited' | 'care' };

export interface MakePlanDeps {
  /** The signed-in user the request belongs to, or null. */
  userId: string | null;
  /** Null when no provider is configured. */
  provider: DraftProvider | null;
  /** `profiles.agreed_version`, written by `agree_to_terms` only. */
  agreedVersion(userId: string): Promise<string | null>;
  /** `terms_version` of the sign-up data. The person can edit it. */
  signUpVersion: unknown;
  /** Called only for someone who agreed to the current terms. */
  begin(userId: string, input: MakePlanInput): Promise<MakeBegin>;
  /** False when a later line took over meanwhile. */
  end(userId: string, makeId: string, end: MakeEnd): Promise<boolean>;
  /** Keeps the server running until this settles, also when the screen is gone. */
  keepAlive(work: Promise<unknown>): void;
  timeoutMs: number;
  /** Receives short diagnostics. Never the text, the answer or the key. */
  log?(message: string): void;
}

export interface MakePlanResponse {
  status: number;
  body: MakePlanResult | { error: { code: string; message: string } };
}

const answer = (result: MakePlanResult['result']): MakePlanResponse => ({
  status: 200,
  body: { result },
});
const refuse = (status: number, code: string, message: string): MakePlanResponse => ({
  status,
  body: { error: { code, message } },
});
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'unknown error');

/** Asks the AI once and reads its answer. Never throws. */
async function askForPlan(
  input: MakePlanInput,
  lastAsk: boolean,
  deps: MakePlanDeps,
): Promise<MakeEnd> {
  if (!deps.provider) return { result: 'failed' };
  // "ㅋㅋㅋㅋ" needs no AI to be asked about.
  if (!lastAsk && checkPlanText(input.line) === 'unclear') return { result: 'unclear' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs);
  try {
    const raw = await deps.provider.complete(buildPlanPrompt(input, lastAsk), controller.signal);
    const read = readPlanAnswer(raw, input);
    if (read?.result === 'plan') {
      return { result: 'ready', draft: read.draft };
    }
    if (read?.result === 'care') return { result: 'care' };
    if (read && !lastAsk) return { result: 'unclear' };
    deps.log?.(`plan rejected: ${deps.provider.name} answer was no plan`);
    return { result: 'failed' };
  } catch (cause) {
    if (cause instanceof ProviderLimitError) return { result: 'limited' };
    deps.log?.(`plan failed: ${controller.signal.aborted ? 'timeout' : messageOf(cause)}`);
    return { result: 'failed' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Makes a plan from one line and keeps it in `plan_starts`, where the screens
 * read it. The order of the steps: docs/design/flows/1-start-build.md §3.
 */
export async function handleMakePlan(body: unknown, deps: MakePlanDeps): Promise<MakePlanResponse> {
  const { userId } = deps;
  if (!userId) return refuse(401, 'unauthorized', 'Sign in first.');
  const line = (body as { line?: unknown } | null)?.line;
  // Before the length: help must not depend on how much was written.
  if (typeof line === 'string' && checkPlanText(line) === 'care') return answer('care');
  const input = MakePlanInputSchema.safeParse(body);
  if (!input.success) {
    return refuse(400, 'invalid_input', 'Send { line (4 to 200 characters), year, start_day }.');
  }

  const make = async (): Promise<MakePlanResponse> => {
    try {
      // The database first. Sign-up data counts by the same rule: editing it says
      // no more than pressing "agree" does. `plan_make_begin`
      // still wants the current version recorded by `agree_to_terms`.
      const agreed =
        isCurrentTerms(await deps.agreedVersion(userId)) || isCurrentTerms(deps.signUpVersion);
      if (!agreed) return answer('no_consent');
      const begun = await deps.begin(userId, input.data);
      if (begun.result !== 'go') return answer(begun.result);
      const end = await askForPlan(input.data, begun.last_ask, deps);
      const keep = () => deps.end(userId, begun.make_id, end);
      // The answer is made and counted; do not lose it to one bad connection.
      const kept = await keep().catch(keep);
      // A later line took over: its state is in the store, so read on there.
      return answer(kept ? end.result : 'making');
    } catch (cause) {
      deps.log?.(`plan not kept: ${messageOf(cause)}`);
      return answer('failed');
    }
  };
  const work = make();
  deps.keepAlive(work);
  return work;
}
