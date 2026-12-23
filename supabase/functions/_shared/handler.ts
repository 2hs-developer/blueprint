import {
  GenerateBoardDraftInputSchema,
  type DraftFallbackReason,
  type GenerateBoardDraftResult,
} from '@blueprint/shared-types';
import { buildDraftPrompt, parseDraft, type DraftProvider } from './draft.ts';

export interface DraftDeps {
  /** The signed-in user the request belongs to, or null. */
  userId: string | null;
  /** Null when no provider is configured. */
  provider: DraftProvider | null;
  /** Records one request; false when the user is over the daily limit. */
  claim(userId: string): Promise<boolean>;
  timeoutMs: number;
  /** Receives short diagnostics. Never the prompt, the answer or the key. */
  log?(message: string): void;
}

export interface DraftResponse {
  status: number;
  body: GenerateBoardDraftResult | { error: { code: string; message: string } };
}

const fallback = (reason: DraftFallbackReason): DraftResponse => ({
  status: 200,
  body: { draft: null, reason },
});

/**
 * Drafts a board from one or two lines of text. Every failure of the AI is
 * answered with `draft: null` and a reason, so the app can start an empty
 * board instead (REQ-03); only a missing login or a bad request is an error.
 */
export async function handleDraftRequest(body: unknown, deps: DraftDeps): Promise<DraftResponse> {
  if (!deps.userId) {
    return { status: 401, body: { error: { code: 'unauthorized', message: 'Sign in first.' } } };
  }
  const input = GenerateBoardDraftInputSchema.safeParse(body);
  if (!input.success) {
    return {
      status: 400,
      body: { error: { code: 'invalid_input', message: 'Send { prompt, year }.' } },
    };
  }
  if (!deps.provider) return fallback('not_configured');
  if (!(await deps.claim(deps.userId))) return fallback('rate_limited');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs);
  try {
    const raw = await deps.provider.complete(buildDraftPrompt(input.data), controller.signal);
    const draft = parseDraft(raw);
    if (!draft) {
      deps.log?.(`draft rejected: ${deps.provider.name} answer did not fit the schema`);
      return fallback('invalid_output');
    }
    return { status: 200, body: { draft } };
  } catch (cause) {
    if (controller.signal.aborted) return fallback('timeout');
    deps.log?.(`draft failed: ${cause instanceof Error ? cause.message : 'unknown error'}`);
    return fallback('provider_error');
  } finally {
    clearTimeout(timer);
  }
}
