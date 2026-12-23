import type { DraftProvider } from './draft.ts';
import { createGeminiProvider } from './gemini.ts';

export const DEFAULT_MODELS: Record<string, string> = { gemini: 'gemini-flash-lite-latest' };

/**
 * Picks the provider from environment variables: LLM_PROVIDER, LLM_API_KEY,
 * LLM_MODEL (optional). Returns null when it is not configured. To add a
 * provider, write `<name>.ts` next to this file and add a case here.
 */
export function providerFromEnv(
  env: (name: string) => string | undefined,
  fetcher?: typeof fetch,
): DraftProvider | null {
  const name = (env('LLM_PROVIDER') ?? '').trim().toLowerCase();
  const apiKey = (env('LLM_API_KEY') ?? '').trim();
  if (!name || !apiKey) return null;
  const model = (env('LLM_MODEL') ?? '').trim() || DEFAULT_MODELS[name];
  switch (name) {
    case 'gemini':
      return createGeminiProvider({ apiKey, model: model ?? '', fetch: fetcher });
    default:
      return null;
  }
}
