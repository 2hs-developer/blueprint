import { readFileSync } from 'node:fs';
import { DEFAULT_PROFILE, DELETE_ACCOUNT_CONFIRMATION } from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  AppError,
  DELETE_ACCOUNT_FUNCTION,
  ERROR_MESSAGES,
  NO_CONSENTS,
  ONBOARDING_OPTIONS,
  PASSWORD_MIN_LENGTH,
  SIGNUP_STEPS,
  TERMS_VERSION,
  agreeAll,
  agreedAtSignUp,
  answerStep,
  button,
  colors,
  connectionGuide,
  contrastRatio,
  createAccountApi,
  currentStep,
  describeScopes,
  exampleProjection,
  foldedSteps,
  fontSize,
  formatRelativeTime,
  isComplete,
  isValidEmail,
  labelFor,
  profileFromAnswers,
  progressOf,
  radius,
  reopenStep,
  resolveTheme,
  signupBlocker,
  spacing,
  startFlow,
  startOnboarding,
  toAppError,
  toCssVariables,
  touchTarget,
} from '../src/index.js';

describe('theme tokens', () => {
  it('uses the PRD 2.1 canvas and Blueprint Cobalt values', () => {
    expect(colors.light).toMatchObject({
      canvas: '#F6F7F9',
      surface: '#FFFFFF',
      accent: '#2B59FF',
    });
    expect(colors.dark).toMatchObject({ canvas: '#0F1115', surface: '#171A21', accent: '#6E8FFF' });
  });

  it('keeps text readable in both themes (WCAG AA 4.5:1)', () => {
    for (const theme of ['light', 'dark'] as const) {
      const c = colors[theme];
      const pairs: [string, string, string][] = [
        ['text on canvas', c.text, c.canvas],
        ['text on surface', c.text, c.surface],
        ['muted on canvas', c.textMuted, c.canvas],
        ['muted on surface', c.textMuted, c.surface],
        ['muted on surfaceAlt', c.textMuted, c.surfaceAlt],
        ['button label', c.onAccent, c.accent],
        ['danger button label', c.onDanger, c.danger],
        ['accent text on surface', c.accent, c.surface],
        ['accent text on accentSoft', c.accent, c.accentSoft],
        ['danger text on surface', c.danger, c.surface],
        ['danger text on dangerSoft', c.danger, c.dangerSoft],
        ['success text on surface', c.success, c.surface],
      ];
      for (const [name, foreground, background] of pairs) {
        expect(contrastRatio(foreground, background), `${theme}: ${name}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
  });

  it('defines one button spec and keeps touch targets above 44px', () => {
    expect(button).toMatchObject({
      minHeight: 56,
      paddingHorizontal: 16,
      radius: 16,
      fontSize: 16,
      fontWeight: '500',
    });
    expect(touchTarget).toBeGreaterThanOrEqual(44);
  });

  it('uses only the spacing and type steps of the confirmed design', () => {
    expect([...new Set(Object.values(spacing))]).toEqual([8, 16, 24, 32, 40]);
    expect([...new Set(Object.values(fontSize))].sort((a, b) => a - b)).toEqual([
      13, 14, 16, 20, 24, 40,
    ]);
    expect([...new Set(Object.values(radius))]).toEqual([8, 16, 24, 999, 7, 22]);
  });

  it('keeps outlines visible (3:1) and preview text readable', () => {
    for (const theme of ['light', 'dark'] as const) {
      const c = colors[theme];
      expect(contrastRatio(c.outline, c.canvas), theme).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(c.outline, c.surface), theme).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(c.text, c.previewTileFilled), theme).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps the colours of the first flow readable (4.5:1) and visible (3:1)', () => {
    for (const theme of ['light', 'dark'] as const) {
      const c = colors[theme];
      const text = [
        ...[c.canvas, c.surface, c.surfaceAlt, c.accentSoft, c.disabled, c.border].map(
          (on) => [c.textSmall, on] as const,
        ),
        [c.placeholder, c.surface],
        [c.text, c.exampleTile],
        [c.text, c.exampleTileCenter],
        [c.accent, c.accentSoft],
        [c.accent, c.surface],
        // The small tag on the example, and the letters on a filled circle.
        [c.canvas, c.text],
        [c.onAccent, c.accent],
      ] as const;
      for (const [front, back] of text) {
        expect(contrastRatio(front, back), `${theme} ${front} ${back}`).toBeGreaterThanOrEqual(4.5);
      }
      const controls = [
        [c.outline, c.surface],
        [c.outline, c.canvas],
        [c.accent, c.border],
        [c.text, c.surface],
      ] as const;
      for (const [front, back] of controls) {
        expect(contrastRatio(front, back), `${theme} ${front} ${back}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('resolves the three theme modes', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(toCssVariables('light')).toContain('--bp-text-muted: #5B6270;');
  });
});

describe('progressive disclosure flow', () => {
  it('opens one step at a time and folds answered steps into chips', () => {
    let flow = startOnboarding();
    expect(currentStep(flow)).toBe('role');
    expect(progressOf(flow).label).toBe('1/3');
    flow = answerStep(flow, 'role', 'student');
    expect(currentStep(flow)).toBe('planning_style');
    expect(foldedSteps(flow)).toEqual(['role']);
    flow = answerStep(flow, 'planning_style', 'big_picture');
    expect(progressOf(flow).label).toBe('3/3');
    flow = answerStep(flow, 'review_cadence', 'monthly');
    expect(isComplete(flow)).toBe(true);
    expect(progressOf(flow)).toMatchObject({ label: '3/3', ratio: 1 });
  });

  it('reopens a chip, folds later steps again and keeps earlier answers', () => {
    let flow = answerStep(
      answerStep(startOnboarding(), 'role', 'student'),
      'planning_style',
      'big_picture',
    );
    flow = reopenStep(flow, 'role');
    expect(currentStep(flow)).toBe('role');
    expect(foldedSteps(flow)).toEqual([]);
    expect(flow.answers.planning_style).toBe('big_picture');
    // A step that has not been reached cannot be opened.
    expect(reopenStep(startOnboarding(), 'review_cadence').index).toBe(0);
  });
});

describe('profile onboarding', () => {
  it('offers 5 roles, 3 planning styles and 3 review cadences', () => {
    expect(ONBOARDING_OPTIONS.role).toHaveLength(5);
    expect(ONBOARDING_OPTIONS.planning_style).toHaveLength(3);
    expect(ONBOARDING_OPTIONS.review_cadence).toHaveLength(3);
    expect(labelFor('role', 'employee')).toBe('직장인');
  });

  it('saves the defaults when skipped and keeps what was answered', () => {
    expect(profileFromAnswers({})).toEqual({
      role: DEFAULT_PROFILE.role,
      planning_style: DEFAULT_PROFILE.planning_style,
      review_cadence: DEFAULT_PROFILE.review_cadence,
    });
    expect(profileFromAnswers({ role: 'founder' })).toMatchObject({
      role: 'founder',
      review_cadence: 'weekly',
    });
    expect(profileFromAnswers({ role: 'hacker' }).role).toBe('employee');
  });

  it('starts from saved answers when edited in settings', () => {
    const flow = startOnboarding({
      role: 'student',
      planning_style: 'daily_routine',
      review_cadence: 'daily',
    });
    expect(currentStep(flow)).toBe('role');
    expect(flow.answers.review_cadence).toBe('daily');
  });
});

describe('sign-up', () => {
  const filled = () => {
    let flow = startFlow(SIGNUP_STEPS);
    flow = answerStep(flow, 'email', 'me@example.com');
    flow = answerStep(flow, 'name', '홍길동');
    return answerStep(flow, 'password', 'long-enough-1');
  };

  it('blocks until every field is valid and the required terms are agreed', () => {
    expect(signupBlocker(startFlow(SIGNUP_STEPS), NO_CONSENTS)).toBe('정보를 모두 입력해 주세요.');
    expect(signupBlocker(filled(), NO_CONSENTS)).toBe('필수 약관에 동의하면 가입할 수 있어요.');
    expect(signupBlocker(filled(), { terms: true, privacy: true, marketing: false })).toBeNull();
    expect(signupBlocker(answerStep(filled(), 'password', 'short'), agreeAll(true))).not.toBeNull();
  });

  it('validates email addresses', () => {
    expect(isValidEmail(' me@example.com ')).toBe(true);
    for (const bad of ['', 'me', 'me@', 'me@example', 'a b@example.com']) {
      expect(isValidEmail(bad), bad).toBe(false);
    }
  });
});

describe('errors and formatting', () => {
  it('maps Supabase and network errors to messages that say what to do', () => {
    const cases: [unknown, string][] = [
      [{ message: 'Invalid login credentials', status: 400 }, 'invalid_credentials'],
      [{ message: 'Email not confirmed', code: 'email_not_confirmed' }, 'email_not_confirmed'],
      [{ message: 'User already registered' }, 'already_registered'],
      [{ message: 'email rate limit exceeded', status: 429 }, 'rate_limited'],
      [
        { message: 'Email address not authorized', code: 'email_address_not_authorized' },
        'email_not_allowed',
      ],
      [new TypeError('Failed to fetch'), 'offline'],
      [{ name: 'AuthRetryableFetchError', message: '' }, 'offline'],
      [{ name: 'AuthRetryableFetchError', status: 0, message: '' }, 'offline'],
      // The server answered: that is not the connection.
      [{ name: 'AuthRetryableFetchError', status: 503, message: '' }, 'unknown'],
      [{ message: 'too_many_tokens: at most 10 tokens' }, 'too_many_tokens'],
      [
        { message: 'too_many_boards: delete a board before making a new one (limit 50)' },
        'too_many_boards',
      ],
      [
        { message: 'too_many_reminders: at most 100 reminders can be waiting' },
        'too_many_reminders',
      ],
      [{ message: 'too_many_views: at most 20 views per board' }, 'limit_reached'],
      [
        { message: 'too_many_progress_updates: too many progress changes in one hour' },
        'too_many_updates',
      ],
      [{ message: 'habit_span_too_long: a habit can run for 5 years at most' }, 'invalid_input'],
      [{ message: 'too_many_relations: at most 200 links' }, 'limit_reached'],
      [{ message: 'config_too_large: a view config may be at most 16 kB' }, 'limit_reached'],
      [{ message: 'JWT expired', status: 401 }, 'session_expired'],
      [{ message: 'duplicate key value violates unique constraint "x"' }, 'unknown'],
      [null, 'unknown'],
    ];
    for (const [input, code] of cases) {
      const error = toAppError(input);
      expect(error.code, JSON.stringify(input)).toBe(code);
      expect(error.message).toBe(ERROR_MESSAGES[error.code]);
    }
  });

  it('formats token activity and scopes in Korean', () => {
    const now = '2027-03-15T12:00:00Z';
    expect(formatRelativeTime(null, now)).toBe('아직 사용 안 함');
    expect(formatRelativeTime('2027-03-15T11:59:40Z', now)).toBe('방금 전');
    expect(formatRelativeTime('2027-03-15T10:00:00Z', now)).toBe('2시간 전');
    expect(formatRelativeTime('2027-03-12T12:00:00Z', now)).toBe('3일 전');
    expect(describeScopes(['read', 'write'])).toBe('읽기·쓰기');
    expect(describeScopes(['read'])).toBe('읽기 전용');
    expect(connectionGuide()[0]).toBe('MCP 주소: https://blueprint-mcp.vercel.app/mcp');
  });
});

describe('guest example board', () => {
  it('is a full 73-cell mandalart with calculated progress', () => {
    const projection = exampleProjection();
    expect(projection.filled_cells).toBe(73);
    expect(projection.areas).toHaveLength(8);
    expect(projection.achievement_pct).toBe(42);
  });
});

describe('account api', () => {
  /** A minimal stand-in for the Supabase client that records what was asked. */
  function fakeClient(overrides: Record<string, unknown> = {}) {
    const calls: { table?: string; method: string; args: unknown[] }[] = [];
    const session = {
      user: { id: 'user-1', email: 'me@example.com', user_metadata: { name: '홍길동' } },
    };
    const builder = (table: string, result: unknown) => {
      const chain: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'order', 'update', 'insert', 'delete']) {
        chain[method] = (...args: unknown[]) => {
          calls.push({ table, method, args });
          return chain;
        };
      }
      chain.maybeSingle = async () => result;
      chain.single = async () => result;
      chain.then = (resolve: (value: unknown) => unknown) => resolve(result);
      return chain;
    };
    const client = {
      auth: {
        getSession: async () => ({ data: { session }, error: null }),
        signUp: async (input: unknown) => {
          calls.push({ method: 'signUp', args: [input] });
          return { data: { user: { id: 'user-1', identities: [{}] }, session: null }, error: null };
        },
        signInWithPassword: async () => ({
          data: { user: null },
          error: { message: 'Invalid login credentials' },
        }),
      },
      from: (table: string) =>
        builder(table, (overrides[table] as unknown) ?? { data: null, error: null }),
      rpc: async (fn: string, args: unknown) => {
        calls.push({ method: `rpc:${fn}`, args: [args] });
        return (overrides.rpc as unknown) ?? { data: null, error: null };
      },
      ...((overrides.client as object) ?? {}),
    };
    return { api: createAccountApi(client as unknown as SupabaseClient), calls };
  }

  it('reads the signed-in user with the name from sign-up', async () => {
    expect(await fakeClient().api.getUser()).toEqual({
      id: 'user-1',
      email: 'me@example.com',
      name: '홍길동',
    });
  });

  it('asks for email confirmation when sign-up returns no session', async () => {
    const { api, calls } = fakeClient();
    const result = await api.signUp({
      email: ' me@example.com ',
      password: 'long-enough-1',
      name: ' 홍길동 ',
      consents: { terms: true, privacy: true, marketing: false },
    });
    expect(result).toEqual({ status: 'confirm_email' });
    const sent = calls[0]!.args[0] as { email: string; options: { data: Record<string, unknown> } };
    expect(sent.email).toBe('me@example.com');
    expect(sent.options.data).toMatchObject({ name: '홍길동', marketing_opt_in: false });
    expect(sent.options.data.terms_agreed_at).toBeTruthy();
    expect(sent.options.data).not.toHaveProperty('terms_version');
  });

  it('signs up without a name, and keeps which text was agreed to', async () => {
    const { api, calls } = fakeClient();
    await api.signUp({
      email: 'me@example.com',
      password: 'long-enough-1',
      terms_version: TERMS_VERSION,
    });
    const { data } = (calls[0]!.args[0] as { options: { data: Record<string, unknown> } }).options;
    expect(Object.keys(data).sort()).toEqual(['terms_agreed_at', 'terms_version']);
    expect(agreedAtSignUp(data)).toBe(true);
    expect(agreedAtSignUp({ terms_agreed_at: data.terms_agreed_at })).toBe(false);
    expect(agreedAtSignUp({ terms_version: '2026-01-01' })).toBe(false);
    expect(agreedAtSignUp({ terms_version: '9999-12-31' })).toBe(false);
    expect(agreedAtSignUp(null)).toBe(false);
  });

  it('reports an existing address and wrong credentials with clear errors', async () => {
    const existing = fakeClient({
      client: {
        auth: {
          getSession: async () => ({ data: { session: null }, error: null }),
          signUp: async () => ({
            data: { user: { id: 'x', identities: [] }, session: null },
            error: null,
          }),
        },
      },
    });
    await expect(
      existing.api.signUp({
        email: 'a@b.co',
        password: 'long-enough-1',
        name: 'n',
        consents: NO_CONSENTS,
      }),
    ).rejects.toMatchObject({ code: 'already_registered' });
    await expect(fakeClient().api.signIn('a@b.co', 'wrong')).rejects.toBeInstanceOf(AppError);
    await expect(existing.api.getProfile()).rejects.toMatchObject({ code: 'session_expired' });
  });

  it('saves the default profile on skip and marks onboarding done', async () => {
    const saved = {
      user_id: '00000000-0000-4000-8000-000000000001',
      ...DEFAULT_PROFILE,
      onboarded_at: '2027-01-01T00:00:00+00:00',
      created_at: '2027-01-01T00:00:00+00:00',
      updated_at: '2027-01-01T00:00:00+00:00',
    };
    const { api, calls } = fakeClient({ profiles: { data: saved, error: null } });
    expect(await api.saveProfile()).toEqual(saved);
    // An update of the allowed columns only: an upsert would also write
    // user_id, which the database does not let users change.
    const update = calls.find((call) => call.method === 'update')!.args[0] as Record<
      string,
      unknown
    >;
    expect(update).toMatchObject({
      role: 'employee',
      planning_style: 'step_by_step',
      review_cadence: 'weekly',
    });
    expect(update.onboarded_at).toBeTruthy();
    expect(update).not.toHaveProperty('user_id');
    // The theme is not touched by onboarding.
    expect(update).not.toHaveProperty('theme_mode');
    expect(calls.find((call) => call.method === 'eq')!.args).toEqual(['user_id', 'user-1']);
    expect(calls.some((call) => call.method === 'insert')).toBe(false);
  });

  it('saves the chosen theme mode to the profile', async () => {
    const saved = {
      user_id: '00000000-0000-4000-8000-000000000001',
      ...DEFAULT_PROFILE,
      theme_mode: 'dark',
      onboarded_at: null,
      created_at: '2027-01-01T00:00:00+00:00',
      updated_at: '2027-01-01T00:00:00+00:00',
    };
    const { api, calls } = fakeClient({ profiles: { data: saved, error: null } });
    await api.saveThemeMode('dark');
    expect(calls.find((call) => call.method === 'update')!.args[0]).toEqual({ theme_mode: 'dark' });
  });

  it('creates tokens through the database function and never reads the hash', async () => {
    const created = {
      id: 't1',
      label: 'Claude',
      scopes: ['read', 'write'],
      created_at: '2027-01-01T00:00:00Z',
      token: 'bp_raw',
    };
    const { api, calls } = fakeClient({
      rpc: { data: created, error: null },
      mcp_tokens: { data: [], error: null },
    });
    expect(await api.createToken(' Claude ')).toEqual({ ...created, last_used_at: null });
    expect(calls[0]).toEqual({
      method: 'rpc:create_mcp_token',
      args: [{ p_label: 'Claude', p_scopes: ['read', 'write'] }],
    });
    await api.listTokens();
    const select = calls.find((call) => call.method === 'select')!.args[0] as string;
    expect(select).not.toContain('token_hash');
    await api.revokeToken('t1');
    expect(calls.some((call) => call.method === 'delete')).toBe(true);
    expect(calls.at(-1)).toMatchObject({ method: 'eq', args: ['id', 't1'] });
  });

  describe('a password reset link', () => {
    it('is used through verifyOtp or as a login, and says when it is not valid', async () => {
      const asked: unknown[] = [];
      let error: unknown = null;
      const answer = (name: string) => async (input: unknown) => {
        asked.push([name, input]);
        return { data: {}, error };
      };
      const { api } = fakeClient({
        client: { auth: { verifyOtp: answer('verifyOtp'), setSession: answer('setSession') } },
      });
      await api.openRecovery({ token_hash: 'abc' });
      await api.openRecovery({ access_token: 'a', refresh_token: 'r' });
      expect(asked).toEqual([
        ['verifyOtp', { token_hash: 'abc', type: 'recovery' }],
        ['setSession', { access_token: 'a', refresh_token: 'r' }],
      ]);
      error = { message: 'Email link is invalid or has expired', code: 'otp_expired', status: 403 };
      await expect(api.openRecovery({ token_hash: 'abc' })).rejects.toMatchObject({
        code: 'session_expired',
      });
      error = { name: 'AuthRetryableFetchError', status: 0 };
      await expect(api.openRecovery({ token_hash: 'abc' })).rejects.toMatchObject({
        code: 'offline',
      });
    });
  });

  it('has the same password minimum as the server settings', () => {
    const config = readFileSync(new URL('../../../supabase/config.toml', import.meta.url), 'utf8');
    expect(/^minimum_password_length = (\d+)/m.exec(config)?.[1]).toBe(String(PASSWORD_MIN_LENGTH));
  });

  describe('deleting the account', () => {
    /** A client whose function call answers with `answer`; records the calls. */
    function deleting(answer: unknown, session: unknown = { user: { id: 'user-1' } }) {
      const calls: { method: string; args: unknown[] }[] = [];
      const client = {
        auth: {
          getSession: async () => ({ data: { session }, error: null }),
          signOut: async (options: unknown) => {
            calls.push({ method: 'signOut', args: [options] });
            return { error: null };
          },
        },
        functions: {
          invoke: async (name: string, options: unknown) => {
            calls.push({ method: 'invoke', args: [name, options] });
            if (answer instanceof Error) throw answer;
            return answer;
          },
        },
      };
      return { api: createAccountApi(client as unknown as SupabaseClient), calls };
    }
    const done = { data: { deleted: true, counts: { boards: 1 } }, error: null };
    const httpError = (status: number) => ({
      data: null,
      error: { name: 'FunctionsHttpError', message: 'non-2xx', context: { status } },
    });

    it('calls the function with the confirmation, then clears this device', async () => {
      const { api, calls } = deleting(done);
      await api.deleteAccount(true);
      expect(calls).toEqual([
        {
          method: 'invoke',
          args: [DELETE_ACCOUNT_FUNCTION, { body: { confirm: DELETE_ACCOUNT_CONFIRMATION } }],
        },
        { method: 'signOut', args: [{ scope: 'local' }] },
      ]);
    });

    it('does nothing without the confirmation or without a login', async () => {
      const unconfirmed = deleting(done);
      await expect(unconfirmed.api.deleteAccount(false)).rejects.toMatchObject({
        code: 'invalid_input',
      });
      await expect(
        unconfirmed.api.deleteAccount(undefined as unknown as boolean),
      ).rejects.toMatchObject({ code: 'invalid_input' });
      expect(unconfirmed.calls).toEqual([]);

      const signedOut = deleting(done, null);
      await expect(signedOut.api.deleteAccount(true)).rejects.toMatchObject({
        code: 'session_expired',
      });
      expect(signedOut.calls).toEqual([]);
    });

    it('stays signed in when the server could not finish, so the user can retry', async () => {
      const cases: [unknown, string][] = [
        [httpError(500), 'unknown'],
        [httpError(404), 'unknown'],
        [httpError(400), 'invalid_input'],
        [httpError(429), 'rate_limited'],
        [
          { data: null, error: { name: 'FunctionsFetchError', message: 'Failed to send' } },
          'offline',
        ],
        [{ data: null, error: { name: 'FunctionsRelayError', message: 'relay' } }, 'unknown'],
        [new TypeError('Failed to fetch'), 'offline'],
        [{ data: { deleted: false }, error: null }, 'unknown'],
        [{ data: null, error: null }, 'unknown'],
      ];
      for (const [answer, code] of cases) {
        const { api, calls } = deleting(answer);
        await expect(api.deleteAccount(true)).rejects.toMatchObject({ code });
        expect(calls.map((call) => call.method)).toEqual(['invoke']);
      }
    });

    it('clears the device when the login is no longer valid', async () => {
      const { api, calls } = deleting(httpError(401));
      await expect(api.deleteAccount(true)).rejects.toMatchObject({ code: 'session_expired' });
      expect(calls.map((call) => call.method)).toEqual(['invoke', 'signOut']);
    });

    it('still succeeds when clearing the device fails', async () => {
      const client = {
        auth: {
          getSession: async () => ({ data: { session: { user: { id: 'user-1' } } }, error: null }),
          signOut: async () => {
            throw new Error('storage unavailable');
          },
        },
        functions: { invoke: async () => done },
      };
      await expect(
        createAccountApi(client as unknown as SupabaseClient).deleteAccount(true),
      ).resolves.toBeUndefined();
    });
  });
});
