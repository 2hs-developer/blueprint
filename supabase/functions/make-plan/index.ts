// Supabase Edge Function (Deno): POST { line, year, start_day } -> { result }.
// The plan itself is kept in the table plan_starts, where the screens read it.
// Same secrets as generate-board-draft: LLM_PROVIDER, LLM_API_KEY and
// (optionally) LLM_MODEL, AI_DRAFT_DAILY_LIMIT, AI_DRAFT_GLOBAL_DAILY_LIMIT.
// Build packages/shared-types and packages/core before deploying.
import { createClient } from '@supabase/supabase-js';
import { handleMakePlan, type MakeBegin } from '../_shared/plan-handler.ts';
import { providerFromEnv } from '../_shared/providers.ts';

/** Provided by Supabase: lets work go on after the caller is gone. */
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void };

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

  const result = await handleMakePlan(await request.json().catch(() => null), {
    userId: data.user?.id ?? null,
    provider: providerFromEnv((name) => Deno.env.get(name)),
    agreedVersion: async (userId) => {
      const profile = await admin
        .from('profiles')
        .select('agreed_version')
        .eq('user_id', userId)
        .maybeSingle();
      if (profile.error) throw new Error(profile.error.message);
      return (profile.data?.agreed_version as string | null | undefined) ?? null;
    },
    signUpVersion: data.user?.user_metadata?.terms_version,
    begin: async (userId, input) => {
      const begun = await admin.rpc('plan_make_begin', {
        p_user_id: userId,
        p_line: input.line,
        p_year: input.year,
        // Decides nothing: the database reads the recorded version itself.
        p_agreed: true,
        p_limit: limit,
        p_global_limit: globalLimit,
      });
      if (begun.error) throw new Error(begun.error.message);
      return begun.data as MakeBegin;
    },
    end: async (userId, makeId, end) => {
      const draft = end.result === 'ready' ? end.draft : null;
      const kept = await admin.rpc('plan_make_end', {
        p_user_id: userId,
        p_make_id: makeId,
        p_result: end.result,
        p_draft: draft,
        p_picks: draft?.starters ?? [],
      });
      if (kept.error) throw new Error(kept.error.message);
      return kept.data === true;
    },
    keepAlive: (work) => EdgeRuntime.waitUntil(work),
    timeoutMs: 25_000,
    log: (message) => console.log(message),
  });
  return json(result.status, result.body);
});
