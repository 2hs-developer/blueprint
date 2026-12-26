// Supabase Edge Function (Deno): POST { prompt, year } -> { draft } | { draft: null, reason }.
// Set the secrets LLM_PROVIDER, LLM_API_KEY and (optionally) LLM_MODEL,
// AI_DRAFT_DAILY_LIMIT (per user), AI_DRAFT_GLOBAL_DAILY_LIMIT (all users together).
// The key never leaves the server.
import { createClient } from '@supabase/supabase-js';
import { handleDraftRequest } from '../_shared/handler.ts';
import { providerFromEnv } from '../_shared/providers.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') {
    return json(405, { error: { code: 'method_not_allowed', message: 'Use POST.' } });
  }

  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  });
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  const limit = Number(Deno.env.get('AI_DRAFT_DAILY_LIMIT') ?? '10') || 10;
  const globalLimit = Number(Deno.env.get('AI_DRAFT_GLOBAL_DAILY_LIMIT') ?? '1000') || 1000;

  const result = await handleDraftRequest(await request.json().catch(() => null), {
    userId: data.user?.id ?? null,
    provider: providerFromEnv((name) => Deno.env.get(name)),
    claim: async (userId) => {
      const claimed = await admin.rpc('ai_claim_draft', {
        p_user_id: userId,
        p_limit: limit,
        p_global_limit: globalLimit,
      });
      // If the counter itself fails, refuse rather than spend the shared budget unchecked.
      return claimed.error ? false : claimed.data === true;
    },
    timeoutMs: 25_000,
    log: (message) => console.log(message),
  });
  return json(result.status, result.body);
});
