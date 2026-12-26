/* global process, console */
// The people and plans the tests start from.
//
// The app for the tests, from apps/web, with NEXT_PUBLIC_START_FLOW=1 for all
// but off.mjs, and stopped again afterwards:
//   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399
//   NEXT_PUBLIC_SUPABASE_ANON_KEY=local-test-key
//   pnpm exec next dev -H 127.0.0.1 -p 3123
// Always with `-H 127.0.0.1`: without it Next.js listens on every address of
// the computer, which can be reachable from the internet.
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { startPlanInput } from '@blueprint/core';
import { openBrowser, wait } from './browser.mjs';
import { exampleDraft } from './example.mjs';
import { PASSWORD, startServer } from './server.mjs';

export const APP = process.env.APP ?? 'http://localhost:3123';

export async function open(folder) {
  const pictures = folder ? resolve(folder) : null;
  if (pictures) mkdirSync(pictures, { recursive: true });
  const server = await startServer();
  const browser = await openBrowser();
  const results = [];
  /** Opened inside a check: closed with it, also when it fails. */
  let opened = [];
  let checking = 0;
  const { person: openPerson } = browser;
  browser.person = async (options) => {
    const person = await openPerson(options);
    if (checking) opened.push(person);
    return person;
  };

  async function check(name, run) {
    const start = Date.now();
    checking += 1;
    try {
      await run();
      results.push(true);
      console.log(`ok    ${name} (${Date.now() - start} ms)`);
    } catch (error) {
      results.push(false);
      console.log(`FAIL  ${name}\n${String(error.stack ?? error).slice(0, 700)}`);
    }
    checking -= 1;
    // What a failed check left broken is not the next one's trouble.
    if (!checking) Object.assign(server.state, { broken: [], cut: [], lost: [], refused: [] });
    if (!checking) {
      await Promise.all(opened.map((person) => person.close().catch(() => undefined)));
      opened = [];
    }
  }
  const shot = (person, name) =>
    pictures ? person.picture(join(pictures, `${name}.png`)) : undefined;

  /** A plan from before stages, with progress, notes and two habits. */
  async function oldPlan(
    user,
    { title = '집 정리하기', core = '집을 편하게 만들기', full = false } = {},
  ) {
    const names = [
      '부엌',
      '거실',
      '옷장',
      ...(full ? ['책상', '욕실', '베란다', '현관', '서류'] : []),
    ];
    const areas = names.map((area) => ({
      title: area,
      actions: (full ? [1, 2, 3, 4, 5, 6, 7, 8] : [1, 2, 3]).map((n) => `${area} 할 일 ${n}`),
    }));
    const { rows } = await server.db.query(
      `select app.create_board($1, $2, 2027, $3, $4::jsonb, 'user') as id`,
      [user.id, title, core, JSON.stringify(areas)],
    );
    const { id } = rows[0];
    const goals = (
      await server.db.query(`select id, title from public.goal_nodes where board_id = $1`, [id])
    ).rows;
    const goal = (name) => goals.find((item) => item.title === name).id;
    const today = new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
    await server.rpc(user.id, 'set_goal_repeat', {
      p_goal_id: goal('부엌 할 일 1'),
      p_rule: { kind: 'daily' },
      p_effective_from: today,
      p_source: 'web',
    });
    const cell = (
      await server.db.query('select id from public.cells where goal_node_id = $1', [
        goal('거실 할 일 1'),
      ])
    ).rows[0].id;
    await server.rpc(user.id, 'update_progress', {
      p_cell_id: cell,
      p_progress_pct: 40,
      p_status: null,
      p_expected_pct: null,
      p_source: 'web',
      p_change_id: null,
    });
    return { id, goal };
  }

  /** The example plan, started on `start`. */
  async function newPlan(user, start, { end = '2027-12-31' } = {}) {
    const draft = exampleDraft(start);
    const { board_id } = await server.rpc(user.id, 'start_plan', {
      p_plan: startPlanInput({
        draft,
        picks: draft.starters,
        title: '2027년 계획',
        line: '내년엔 몸 좀 챙기고 엄마랑 여행도 가고 싶어',
        view_type: 'mandalart',
        start_day: start,
        end_day: end,
      }),
      p_change_id: globalThis.crypto.randomUUID(),
    });
    return board_id;
  }

  /** Signs in through the login page, like a person. */
  async function signIn(person, user, path = '/') {
    await person.go(`${APP}/login?next=${encodeURIComponent(path)}`);
    // Large text settles right after the page opens, and can drop the first letters.
    for (let tries = 0; tries < 5; tries += 1) {
      await person.type('이메일', user.email);
      await wait(100);
      const written = await person.run(`document.querySelector('input[type=email]')?.value`);
      if (written === user.email) break;
    }
    await person.type('비밀번호', PASSWORD);
    await person.key('Enter');
  }

  return {
    server,
    browser,
    check,
    shot,
    oldPlan,
    newPlan,
    signIn,
    async finish() {
      browser.stop();
      await server.stop();
      const failed = results.filter((ok) => !ok).length;
      console.log(`${results.length - failed} of ${results.length} passed`);
      process.exit(failed ? 1 : 0);
    },
  };
}
