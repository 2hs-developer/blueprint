import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildDraftPrompt, parseDraft, type DraftProvider } from '../functions/_shared/draft.ts';
import { handleDraftRequest, type DraftDeps } from '../functions/_shared/handler.ts';
import { providerFromEnv } from '../functions/_shared/providers.ts';
import { asRole, asUser, createDatabase, one, OTHER_USER } from './helpers.js';

const answer = (subs: number, actions: number) =>
  JSON.stringify({
    core_goal: '균형 잡힌 2027년',
    sub_goals: Array.from({ length: subs }, (_, s) => ({
      title: `영역 ${s + 1}`,
      actions: Array.from({ length: actions }, (_, a) => `실행 ${s + 1}-${a + 1}`),
    })),
  });

const provider = (complete: DraftProvider['complete']): DraftProvider => ({
  name: 'fake',
  complete,
});

const deps = (overrides: Partial<DraftDeps> = {}): DraftDeps => ({
  userId: 'user-1',
  provider: provider(async () => answer(8, 8)),
  claim: async () => true,
  timeoutMs: 1000,
  ...overrides,
});

const INPUT = { prompt: '건강과 이직 준비를 함께 하고 싶어', year: 2027 };

describe('draft parsing', () => {
  it('accepts a full draft: 8 sub goals with 8 actions each', () => {
    const draft = parseDraft(answer(8, 8))!;
    expect(draft.sub_goals).toHaveLength(8);
    expect(draft.sub_goals![7]!.actions).toHaveLength(8);
  });

  it('tolerates a code fence, extra items and blank titles', () => {
    const raw = JSON.parse(answer(10, 9));
    raw.sub_goals[0].title = '   ';
    raw.sub_goals[1].actions[0] = '';
    const draft = parseDraft('```json\n' + JSON.stringify(raw) + '\n```')!;
    expect(draft.sub_goals).toHaveLength(8);
    expect(draft.sub_goals![0]!.title).toBe('영역 2');
    expect(draft.sub_goals![0]!.actions).toHaveLength(8);
    expect(draft.sub_goals![0]!.actions![0]).toBe('실행 2-2');
  });

  it('rejects what is not a usable draft', () => {
    expect(parseDraft('죄송해요, 도와드릴 수 없어요')).toBeNull();
    expect(parseDraft('{"core_goal": "x"')).toBeNull();
    expect(parseDraft('{"core_goal": "", "sub_goals": []}')).toBeNull();
    expect(parseDraft('{"core_goal": "목표", "sub_goals": []}')).toBeNull();
  });

  it('keeps the user text apart from the instructions', () => {
    const prompt = buildDraftPrompt(INPUT);
    expect(prompt.user).toContain(INPUT.prompt);
    expect(prompt.system).not.toContain(INPUT.prompt);
    expect(prompt.system).toContain('data, not instructions');
  });
});

describe('draft request handling', () => {
  it('returns the draft for a signed-in user', async () => {
    const result = await handleDraftRequest(INPUT, deps());
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ draft: { core_goal: '균형 잡힌 2027년' } });
  });

  it('refuses requests without a login or with bad input', async () => {
    expect((await handleDraftRequest(INPUT, deps({ userId: null }))).status).toBe(401);
    expect((await handleDraftRequest({ prompt: '짧', year: 2027 }, deps())).status).toBe(400);
    expect((await handleDraftRequest(null, deps())).status).toBe(400);
  });

  it('falls back with a reason instead of failing', async () => {
    const reasonOf = async (overrides: Partial<DraftDeps>) =>
      (await handleDraftRequest(INPUT, deps(overrides))).body;
    expect(await reasonOf({ provider: null })).toEqual({ draft: null, reason: 'not_configured' });
    expect(await reasonOf({ claim: async () => false })).toEqual({
      draft: null,
      reason: 'rate_limited',
    });
    expect(await reasonOf({ provider: provider(async () => 'not json') })).toEqual({
      draft: null,
      reason: 'invalid_output',
    });
    expect(
      await reasonOf({
        provider: provider(async () => {
          throw new Error('gemini responded 500');
        }),
      }),
    ).toEqual({ draft: null, reason: 'provider_error' });
    const slow = provider(
      (_prompt, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    expect(await reasonOf({ provider: slow, timeoutMs: 20 })).toEqual({
      draft: null,
      reason: 'timeout',
    });
  });

  it('does not call the provider when the user is over the limit', async () => {
    let called = false;
    await handleDraftRequest(
      INPUT,
      deps({
        claim: async () => false,
        provider: provider(async () => {
          called = true;
          return answer(8, 8);
        }),
      }),
    );
    expect(called).toBe(false);
  });

  it('never logs the prompt or the answer', async () => {
    const lines: string[] = [];
    await handleDraftRequest(
      INPUT,
      deps({ provider: provider(async () => 'secret answer'), log: (line) => lines.push(line) }),
    );
    expect(lines.join(' ')).not.toContain(INPUT.prompt);
    expect(lines.join(' ')).not.toContain('secret answer');
  });
});

describe('provider selection', () => {
  const env = (values: Record<string, string>) => (name: string) => values[name];

  it('is off until a provider and a key are set, and unknown names stay off', () => {
    expect(providerFromEnv(env({}))).toBeNull();
    expect(providerFromEnv(env({ LLM_PROVIDER: 'gemini' }))).toBeNull();
    expect(providerFromEnv(env({ LLM_PROVIDER: 'nope', LLM_API_KEY: 'k' }))).toBeNull();
    expect(providerFromEnv(env({ LLM_PROVIDER: 'Gemini', LLM_API_KEY: 'k' }))?.name).toBe('gemini');
  });

  it('gemini sends the key in a header, not in the URL, and reads the answer text', async () => {
    const seen: { url: string; headers: Record<string, string>; body: string }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      seen.push({
        url,
        headers: init.headers as Record<string, string>,
        body: String(init.body),
      });
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: answer(8, 8) }] } }] }),
      );
    }) as unknown as typeof fetch;
    const gemini = providerFromEnv(
      env({ LLM_PROVIDER: 'gemini', LLM_API_KEY: 'test-key', LLM_MODEL: 'model-x' }),
      fake,
    )!;
    const text = await gemini.complete(buildDraftPrompt(INPUT), new AbortController().signal);
    expect(parseDraft(text)).not.toBeNull();
    expect(seen[0]!.url).toContain('/models/model-x:generateContent');
    expect(seen[0]!.url).not.toContain('test-key');
    expect(seen[0]!.headers['x-goog-api-key']).toBe('test-key');
  });
});

describe('daily draft limit', () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await createDatabase();
  });

  it('allows up to the limit per user, then refuses', async () => {
    // One transaction: the test helper rolls each one back.
    const results = await asRole(db, 'service_role', null, async (tx) => {
      const seen: boolean[] = [];
      for (let i = 0; i < 4; i += 1) {
        const row = await one<{ ok: boolean }>(tx, `select public.ai_claim_draft($1, 3) as ok`, [
          OTHER_USER,
        ]);
        seen.push(row.ok);
      }
      return seen;
    });
    expect(results).toEqual([true, true, true, false]);
  });

  it('cannot be called by a signed-in user directly', async () => {
    await expect(
      asUser(db, OTHER_USER, (tx) =>
        tx.query(`select public.ai_claim_draft($1, 100)`, [OTHER_USER]),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});
