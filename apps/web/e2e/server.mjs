/* global Buffer, URL, URLSearchParams, setTimeout */
// Stands in for Supabase on this computer: the real migrations in an
// in-process PostgreSQL, behind as much of its web address as the app uses.
// Nothing leaves this machine and no real account is involved.
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { checkPlanText } from '@blueprint/core';
import { createDatabase } from '../../../supabase/tests/helpers.ts';
import { exampleDraft } from './example.mjs';

export const API_PORT = 54399;
export const API_URL = `http://127.0.0.1:${API_PORT}`;
export const PASSWORD = 'only-for-this-test';

const base64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const quoted = (name) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`unexpected name: ${name}`);
  return `"${name}"`;
};

export async function startServer() {
  const db = await createDatabase({ seed: false });
  /** What the tests change while the app runs. */
  const state = {
    /** What `make-plan` answers: ok, slow, fail, limit, unclear. */
    ai: 'ok',
    aiMs: 600,
    /** The clock of the person, where a plan has to be made on their day. */
    now: null,
    /** Paths (part of them) that fail, with a 500 or without an answer. */
    broken: [],
    cut: [],
    /** Functions that say no to what they were given. */
    refused: [],
    /** Functions that do their work while the answer gets lost. */
    lost: [],
    users: new Map(),
    /** Someone who signed up and has not pressed the button in the mail. */
    unconfirmed: new Set(),
    mails: [],
    calls: [],
    /**
     * Who is signed in at the company, for its page here: `id`, `email` (null:
     * not given) and `verified`. `broken`: its login fails after the button.
     */
    person: { id: 'k-1', email: 'new@example.test', verified: true, broken: false },
    /** What was asked of the company, and the codes that nobody has used yet. */
    asked: [],
    codes: new Map(),
  };

  const userOf = (id) => [...state.users.values()].find((user) => user.id === id) ?? null;
  const publicUser = ({ id, email, name, data, providers = ['email'] }) => ({
    id,
    email: email ?? '',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: providers[0], providers },
    user_metadata: { name, ...data },
    identities: providers.map((provider) => ({ id, provider })),
    created_at: '2026-01-01T00:00:00Z',
    email_confirmed_at: '2026-01-01T00:00:00Z',
  });
  const session = (user) => {
    const exp = Math.floor(Date.now() / 1000) + 400 * 24 * 3600;
    const claims = { sub: user.id, email: user.email, role: 'authenticated', exp };
    return {
      access_token: `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64(claims)}.c2ln`,
      token_type: 'bearer',
      expires_in: exp - Math.floor(Date.now() / 1000),
      expires_at: exp,
      refresh_token: user.id,
      user: publicUser(user),
    };
  };

  async function addUser(email, { agreed = true, name = '', data = {} } = {}) {
    const user = { id: randomUUID(), email, name, data, password: PASSWORD };
    state.users.set(email ?? user.id, user);
    await db
      .query('insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())', [
        user.id,
        email,
      ])
      .catch(() =>
        db.query('insert into auth.users (id, email) values ($1, $2)', [user.id, email]),
      );
    if (agreed) await as(user.id, (tx) => tx.query(`select public.agree_to_terms('2026-12-26')`));
    return user;
  }

  /**
   * The account for someone the company sends back, with the rules of Supabase
   * (auth/internal/models/linking.go, v2.200.0). A text: why there is none.
   */
  async function socialUser(provider, { id, email, verified }) {
    const known = [...state.users.values()].find((user) => user.links?.[provider] === id);
    if (known) return known;
    const other = email ? state.users.get(email) : null;
    if (other && verified) {
      if (state.unconfirmed.delete(email)) {
        // Somebody signed up with this address and never proved it: that way in is closed.
        Object.assign(other, { password: null, data: {}, providers: [] });
      }
      other.providers = [...(other.providers ?? ['email']), provider];
      other.links = { ...other.links, [provider]: id };
      return other;
    }
    if (email && !other && !verified) {
      state.mails.push(email);
      return 'provider_email_needs_verification';
    }
    const user = await addUser(other ? null : email, { agreed: false });
    Object.assign(user, { password: null, providers: [provider], links: { [provider]: id } });
    return user;
  }

  /** The page of the company: who it is, and two buttons. */
  const companyPage = (provider, url) => {
    const link = (answer) => `/auth/v1/callback?${url.searchParams}&answer=${answer}`;
    return `<!doctype html><meta charset="utf-8"><title>${provider}</title><h1>가짜 ${provider}</h1>
      <a href="${link('yes').replaceAll('&', '&amp;')}">동의하고 계속하기</a><br>
      <a href="${link('no').replaceAll('&', '&amp;')}">취소</a>`;
  };
  async function companyAnswer(url) {
    const back = new URL(url.searchParams.get('redirect_to'));
    const fail = (error, code) => {
      const said = new URLSearchParams({ error, ...(code ? { error_code: code } : {}) });
      said.forEach((value, name) => back.searchParams.set(name, value));
      back.hash = `${said}&sb=`;
      return back.href;
    };
    if (url.searchParams.get('answer') === 'no') return fail('access_denied');
    if (state.person.broken) return fail('server_error', 'unexpected_failure');
    const user = await socialUser(url.searchParams.get('provider'), state.person);
    if (typeof user === 'string') return fail('access_denied', user);
    const code = randomUUID();
    state.codes.set(code, { user, challenge: url.searchParams.get('code_challenge') });
    back.searchParams.set('code', code);
    return back.href;
  }

  /** Runs as the signed-in person, like the API does. Row level security applies. */
  async function as(userId, run) {
    return db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
      await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`);
      return run(tx);
    });
  }

  async function rpc(userId, name, args) {
    const { rows } = await db.query(
      `select p.proretset, p.proargnames as names,
              array(select format_type(t, null) from unnest(p.proargtypes) t) as types
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = $1`,
      [name],
    );
    const fn = rows.find(({ names }) =>
      Object.keys(args).every((key) => (names ?? []).includes(key)),
    );
    if (!fn) throw Object.assign(new Error(`no function ${name}`), { code: 'PGRST202' });
    const keys = Object.keys(args);
    const values = keys.map((key) => {
      const type = fn.types[fn.names.indexOf(key)];
      const value = args[key];
      return /^json/.test(type) && value !== null ? JSON.stringify(value) : value;
    });
    const list = keys
      .map((key, index) => `${quoted(key)} => $${index + 1}::${fn.types[fn.names.indexOf(key)]}`)
      .join(', ');
    const call = `public.${quoted(name)}(${list})`;
    const result = await as(userId, (tx) =>
      tx.query(
        fn.proretset ? `select to_jsonb(t) as v from ${call} t` : `select to_jsonb(${call}) as v`,
        values,
      ),
    );
    return fn.proretset ? result.rows.map(({ v }) => v) : (result.rows[0]?.v ?? null);
  }

  const OPERATORS = { eq: '=', gte: '>=', lte: '<=', gt: '>', lt: '<', neq: '<>' };
  function where(params, values) {
    const parts = [];
    let from = '';
    for (const [key, filter] of params) {
      if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(key)) continue;
      const [, operator, value] = /^(\w+)\.(.*)$/s.exec(filter) ?? [];
      let column = `t.${key.includes('.') ? '' : quoted(key)}`;
      if (key === 'goal_nodes.board_id') column = 'g.board_id';
      if (key === 'goal_nodes.boards.is_archived') column = 'b.is_archived';
      if (key.includes('.')) {
        from =
          ' join public.goal_nodes g on g.id = t.goal_node_id join public.boards b on b.id = g.board_id';
      }
      if (operator === 'in') {
        const list = value
          .slice(1, -1)
          .split(',')
          .map((one) => one.replace(/^"|"$/g, ''));
        values.push(list);
        parts.push(`${column}::text = any($${values.length}::text[])`);
      } else if (operator === 'is')
        parts.push(`${column} is ${value === 'null' ? 'null' : 'not null'}`);
      else {
        values.push(value);
        parts.push(`${column} ${OPERATORS[operator]} $${values.length}`);
      }
    }
    return { from, sql: parts.length ? ` where ${parts.join(' and ')}` : '' };
  }

  async function rest(userId, method, table, params, body, headers) {
    const name = `public.${quoted(table)}`;
    const values = [];
    if (method === 'GET' || method === 'HEAD') {
      const filter = where(params, values);
      const order = (params.get('order') ?? '')
        .split(',')
        .filter(Boolean)
        .map((part) => {
          const [column, direction = 'asc'] = part.split('.');
          return `t.${quoted(column)} ${direction === 'desc' ? 'desc' : 'asc'}`;
        });
      const limit = params.get('limit');
      const joined = filter.from
        ? `, 'goal_nodes', jsonb_build_object('board_id', g.board_id, 'boards', jsonb_build_object('is_archived', b.is_archived))`
        : '';
      const { rows } = await as(userId, (tx) =>
        tx.query(
          `select to_jsonb(t)${joined ? ` || jsonb_build_object(${joined.slice(2)})` : ''} as v from ${name} t${filter.from}${filter.sql}` +
            (order.length ? ` order by ${order.join(', ')}` : '') +
            (limit ? ` limit ${Number(limit)} offset ${Number(params.get('offset') ?? 0)}` : ''),
          values,
        ),
      );
      return { rows: rows.map(({ v }) => v), always: true };
    }
    const wanted = /return=representation/.test(headers.prefer ?? '');
    let sql;
    if (method === 'PATCH') {
      const sets = Object.entries(body).map(([key, value]) => {
        values.push(
          value !== null && typeof value === 'object' && !Array.isArray(value)
            ? JSON.stringify(value)
            : value,
        );
        return `${quoted(key)} = $${values.length}`;
      });
      sql = `update ${name} t set ${sets.join(', ')}${where(params, values).sql}`;
    } else if (method === 'DELETE') sql = `delete from ${name} t${where(params, values).sql}`;
    else {
      const keys = Object.keys(body);
      values.push(...Object.values(body));
      sql = `insert into ${name} as t (${keys.map(quoted).join(', ')}) values (${keys.map((_, index) => `$${index + 1}`).join(', ')})`;
    }
    const { rows } = await as(userId, (tx) =>
      tx.query(`${sql} returning to_jsonb(t) as v`, values),
    );
    return { rows: rows.map(({ v }) => v), always: wanted };
  }

  /** `make-plan` with a ready answer in place of the AI. */
  async function makePlan(user, { line, year, start_day }) {
    if (checkPlanText(line) === 'care') return 'care';
    const { rows } = await db.query(
      'select public.plan_make_begin($1, $2, $3, false, 1000, 1000) as v',
      [user.id, line, year],
    );
    const begun = rows[0].v;
    if (begun.result !== 'go') return begun.result;
    const { ai } = state;
    if (state.now) {
      await db.query('update public.plan_starts set making_since = $2 where user_id = $1', [
        user.id,
        state.now,
      ]);
    }
    const end = async (result) => {
      const draft = result === 'ready' ? exampleDraft(start_day) : null;
      await db.query('select public.plan_make_end($1, $2, $3, $4::jsonb, $5::jsonb)', [
        user.id,
        begun.make_id,
        result,
        draft && JSON.stringify(draft),
        JSON.stringify(draft?.starters ?? []),
      ]);
      return result;
    };
    await new Promise((done) => setTimeout(done, state.aiMs));
    if (ai === 'fail') return end('failed');
    if (ai === 'limit') return end('limited');
    if (ai === 'unclear' && !begun.last_ask) return end('unclear');
    return end('ready');
  }

  async function auth(path, url, body, userId) {
    if (path === 'token') {
      const grant = url.searchParams.get('grant_type');
      if (grant === 'pkce') {
        const found = state.codes.get(body.auth_code);
        state.codes.delete(body.auth_code);
        const proof = createHash('sha256').update(body.code_verifier).digest('base64url');
        return found?.challenge === proof
          ? [200, session(found.user)]
          : [400, { code: 400, error_code: 'bad_code_verifier', msg: 'no' }];
      }
      const user =
        grant === 'refresh_token' ? userOf(body.refresh_token) : state.users.get(body.email);
      const right = grant === 'refresh_token' || user?.password === body.password;
      if (!user || !right) {
        return [
          400,
          { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' },
        ];
      }
      if (state.unconfirmed.has(user.email)) {
        return [400, { code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' }];
      }
      return [200, session(user)];
    }
    if (path === 'signup') {
      if (!state.users.has(body.email)) {
        const user = await addUser(body.email, { agreed: false });
        user.password = body.password;
        user.data = body.data;
        state.unconfirmed.add(body.email);
        state.mails.push(body.email);
        return [200, publicUser(user)];
      }
      return [200, { ...publicUser({ id: randomUUID(), email: body.email }), identities: [] }];
    }
    if (path === 'user') {
      const user = userOf(userId);
      return user
        ? [200, publicUser(user)]
        : [401, { code: 401, error_code: 'bad_jwt', msg: 'no' }];
    }
    if (path === 'verify') {
      const user = [...state.users.values()].find((one) => `hash-${one.id}` === body.token_hash);
      if (!user) return [403, { code: 403, error_code: 'otp_expired', msg: 'expired' }];
      state.unconfirmed.delete(user.email);
      return [200, session(user)];
    }
    if (path === 'resend' || path === 'recover') {
      state.mails.push(body.email);
      return [200, {}];
    }
    return [200, {}];
  }

  const server = createServer((request, response) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => void answer(request, response, Buffer.concat(chunks).toString()));
  });

  async function answer(request, response, text) {
    const url = new URL(request.url, API_URL);
    const headers = {
      'access-control-allow-origin': request.headers.origin ?? '*',
      'access-control-allow-headers': request.headers['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': '*',
      'access-control-expose-headers': '*',
    };
    const send = (status, value, more = {}) => {
      response.writeHead(status, { ...headers, 'content-type': 'application/json', ...more });
      response.end(value === undefined || request.method === 'HEAD' ? '' : JSON.stringify(value));
    };
    if (request.method === 'OPTIONS') return send(204);
    const [, area, , ...rest_] = url.pathname.split('/');
    const path = rest_.join('/');
    state.calls.push(`${request.method} ${area}/${path}`);
    if (state.cut.some((part) => url.pathname.includes(part))) return response.destroy();
    if (state.broken.some((part) => url.pathname.includes(part))) {
      return send(500, { code: 'XX000', message: 'broken for the test' });
    }
    try {
      const body = text ? JSON.parse(text) : {};
      const token = (request.headers.authorization ?? '').split('.')[1];
      let userId = null;
      try {
        userId = JSON.parse(Buffer.from(token, 'base64url').toString()).sub ?? null;
      } catch {
        // The public key: nobody is signed in.
      }
      if (area === 'auth' && path === 'authorize') {
        const asked = Object.fromEntries(url.searchParams);
        state.asked.push(asked);
        if (new URL(asked.redirect_to).pathname !== '/auth/return') throw new Error('not allowed');
        response.writeHead(200, { 'content-type': 'text/html' });
        return response.end(companyPage(asked.provider, url));
      }
      if (area === 'auth' && path === 'callback') {
        const location = await companyAnswer(url);
        // For a test that stands in for the browser window of the app.
        if (url.searchParams.has('say')) return send(200, { location });
        response.writeHead(302, { location });
        return response.end();
      }
      if (area === 'auth') return send(...(await auth(path, url, body, userId)));
      if (area === 'functions') {
        if (path === 'delete-account') return send(200, { deleted: true, counts: {} });
        return send(200, { result: await makePlan(userOf(userId), body) });
      }
      if (path.startsWith('rpc/')) {
        if (state.refused.includes(path.slice(4))) {
          return send(400, { code: '22023', message: 'invalid_plan' });
        }
        const value = await rpc(userId, path.slice(4), body);
        if (state.lost.includes(path.slice(4))) return response.destroy();
        return send(200, value);
      }
      const { rows, always } = await rest(
        userId,
        request.method,
        path,
        url.searchParams,
        body,
        request.headers,
      );
      if (/pgrst\.object/.test(request.headers.accept ?? '')) {
        return rows.length === 1
          ? send(200, rows[0])
          : send(406, {
              code: 'PGRST116',
              message: 'not one row',
              details: `The result contains ${rows.length} rows`,
            });
      }
      send(always ? 200 : 204, always ? rows : undefined, {
        'content-range': `0-${rows.length}/${rows.length}`,
      });
    } catch (error) {
      send(400, { code: error.code ?? 'XX000', message: error.message, details: null, hint: null });
    }
  }

  await new Promise((done) => server.listen(API_PORT, '127.0.0.1', done));
  return {
    db,
    state,
    as,
    rpc,
    addUser,
    confirm: (email) => state.unconfirmed.delete(email),
    stop: () => new Promise((done) => server.close(done)),
  };
}
