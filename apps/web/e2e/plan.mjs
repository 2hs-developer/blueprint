/* global console, process */
// Today and Plan, for a plan from before and for the new kind, with nothing
// that people can do now left out: node apps/web/e2e/plan.mjs [folder]
// The app for it listens on this computer only (-H 127.0.0.1): see world.mjs.
import { wait } from './browser.mjs';
import { APP, open } from './world.mjs';

const { server, browser, check, shot, oldPlan, newPlan, signIn, finish } = await open(
  process.argv[2],
);
/** The person's day: until 4 a.m. it is the one before. */
const day = (days = 0) =>
  new Date(Date.now() + 5 * 3600e3 + days * 864e5).toISOString().slice(0, 10);
const expect = (value, what) => {
  if (!value) throw new Error(what);
};
const sheet = `!!document.querySelector('dialog[open]')`;

const old = await server.addUser('old@example.test');
const plan = await oldPlan(old);
const me = await browser.person();
const count = async (table, where, ...values) =>
  (await server.db.query(`select count(*)::int as n from public.${table} where ${where}`, values))
    .rows[0].n;

await check('an older plan: today has its four things', async () => {
  await signIn(me, old);
  await me.sees('부엌 할 일 1');
  expect((await me.run(`document.querySelectorAll('.st-card .st-tick').length`)) === 4, '4');
  await shot(me, 'old-today');
});
await check('a habit and a thing done once are ticked and taken back', async () => {
  await me.press('부엌 할 일 1, 아직 안 했어요');
  await me.until(`!!document.querySelector('[aria-label="부엌 할 일 1, 했어요"]')`);
  await me.press('거실 할 일 1, 아직 안 했어요');
  await wait(500);
  const checks = () => count('habit_checks', 'goal_node_id = $1', plan.goal('부엌 할 일 1'));
  expect((await checks()) === 1, 'the check was not saved');
  await me.press('부엌 할 일 1, 했어요');
  await me.press('거실 할 일 1, 했어요');
  await wait(500);
  expect((await checks()) === 0, 'the check was not taken back');
  const { rows } = await server.db.query(
    'select progress_pct from public.goal_nodes where id = $1',
    [plan.goal('거실 할 일 1')],
  );
  expect(rows[0].progress_pct === 40, `40% became ${rows[0].progress_pct}%`);
});
await check('an item opens the sheet it always had', async () => {
  await me.press('거실 할 일 140%');
  await me.until(sheet);
  await wait(300);
  await shot(me, 'old-item');
  await me.key('Escape');
  await me.until(`!${sheet}`);
});
await check('the plan tab: percents, areas and what is being done', async () => {
  await me.press('계획');
  await me.sees('하고 있는 일');
  await me.sees('집을 편하게 만들기');
  await shot(me, 'old-plan');
  await me.press('거실, ');
  await me.sees('거실 할 일 3');
  await shot(me, 'old-area');
});
await check('an item is added to an area', async () => {
  await me.press('할 일 더하기');
  await wait(200);
  await shot(me, 'old-add');
  await me.run(`document.querySelector('dialog[open] input, dialog[open] textarea').focus()`);
  await me.send('Input.insertText', { text: '창문 닦기' });
  await me.press('저장');
  await wait(600);
  expect((await count('goal_nodes', `title = '창문 닦기'`)) === 1, 'not saved');
  await me.key('Escape');
  await wait(100);
  if (await me.run(sheet)) await me.key('Escape');
});
await check('the shape is changed and stays', async () => {
  await me.press('9칸 표');
  await shot(me, 'old-shapes');
  await me.press('할 일 목록');
  await me.sees('거실 할 일 1');
  await wait(400);
  await me.go(`${APP}/b/${plan.id}`);
  await me.until(`!!document.querySelector('.st-area')`);
  await shot(me, 'old-plan-list');
  await me.press('할 일 목록');
  await me.press('9칸 표');
});
await check('links into a plan open what they name', async () => {
  await me.go(`${APP}/b/${plan.id}?area=0`);
  await me.sees('부엌 할 일 3');
  await me.go(`${APP}/b/${plan.id}?goal=${plan.goal('옷장 할 일 2')}`);
  await me.until(`document.querySelector('dialog[open]')?.innerText.includes('옷장 할 일 2')`);
});
await check('back and forth between the tabs, also with the back button', async () => {
  await me.go(`${APP}/`);
  await me.press('계획');
  await me.sees('내 계획');
  await me.run('history.back()');
  await me.until(`document.querySelector('.st-tabs [aria-current]').textContent==='오늘'`);
});
await check('managing the plan: rename, copy, archive, bring back, delete', async () => {
  const title = async (id) =>
    (await server.db.query('select title, is_archived from public.boards where id = $1', [id]))
      .rows[0];
  const manage = async (what) => {
    await me.press('이 계획 관리');
    await me.press(what);
  };
  await me.press('계획');
  await me.press('이 계획 관리');
  await me.until(sheet);
  await wait(200);
  await shot(me, 'old-manage');
  await me.press('이름 고치기');
  await me.type('계획 이름', '집 돌보기');
  await me.press('저장');
  await me.sees('이름을 바꿨어요');
  expect((await title(plan.id)).title === '집 돌보기', 'not renamed');

  await manage('복제하기');
  await me.sees('목표를 그대로 옮긴 새 계획을 만들어요.');
  await me.press('복제하기');
  await me.until(`location.pathname.startsWith('/b/')`);
  const copy = (await me.run('location.pathname')).slice(3);
  expect(copy !== plan.id, 'still the first one');
  expect((await title(copy)).title === '집 돌보기 복사본', 'the copy has another name');
  await me.sees('하고 있는 일');

  await manage('보관하기');
  await me.sees('보관했어요');
  await me.sees('보관한 계획이에요.');
  expect((await title(copy)).is_archived, 'not archived');
  await manage('다시 꺼내기');
  await me.sees('다시 꺼냈어요');
  expect(!(await title(copy)).is_archived, 'still archived');

  await manage('삭제하기');
  await me.sees('이 계획을 삭제할까요?');
  await shot(me, 'old-delete');
  // Back answers the question with no, and leads to the menu.
  await me.run('history.back()');
  await me.sees('이름 고치기');
  await me.press('삭제하기');
  await me.press('삭제하기');
  await me.until(`location.pathname === '/'`);
  await me.sees('부엌 할 일 1');
  expect(!(await title(copy)), 'not deleted');
  expect((await title(plan.id)).title === '집 돌보기', 'the wrong one is gone');
});
await check('nothing on the plan screens says "보드"', async () => {
  const person = await browser.person();
  await signIn(person, old, '/?tab=plan');
  await person.sees('하고 있는 일');
  const clean = async (where) => expect(!(await person.has('보드')), `보드 on ${where}`);
  await clean('the plan tab');
  for (const [press, where] of [
    ['이름 고치기', 'rename'],
    ['복제하기', 'copy'],
    ['삭제하기', 'delete'],
  ]) {
    await person.press('이 계획 관리');
    await clean('the menu');
    await person.press(press);
    await wait(100);
    await clean(where);
    await person.run('history.back()');
    await wait(150);
    await person.run('history.back()');
    await person.until(`!${sheet}`);
  }
});
await check('the area sheet ticks, and stays open', async () => {
  const person = await browser.person();
  await signIn(person, old, `/b/${plan.id}?area=1`);
  await person.sees('거실 할 일 3');
  await shot(person, 'old-area-ticks');
  const done = async () =>
    (
      await server.db.query('select status from public.goal_nodes where id = $1', [
        plan.goal('거실 할 일 2'),
      ])
    ).rows[0].status;
  await person.press('거실 할 일 2, 아직 안 했어요');
  await person.until(
    `!!document.querySelector('dialog[open] [aria-label="거실 할 일 2, 했어요"]')`,
  );
  await wait(500);
  expect(await person.run(sheet), 'the sheet was closed');
  expect((await done()) === 'done', 'not saved');
  await shot(person, 'old-area-ticked');
  await person.press('거실 할 일 2, 했어요');
  await wait(500);
  expect(await person.run(sheet), 'the sheet was closed');
  expect((await done()) !== 'done', 'not taken back');
});
await check('colours are there, with their names', async () => {
  const paint = (title, color) =>
    server.db.query('update public.goal_nodes set color = $2 where id = $1', [
      plan.goal(title),
      color,
    ]);
  await paint('거실', '#0E9F6E');
  await paint('거실 할 일 1', '#7C3AED');
  const person = await browser.person();
  await signIn(person, old, `/b/${plan.id}`);
  await person.until(`!!document.querySelector('[aria-label^="거실, "][aria-label$=", 초록"]')`);
  const seen = (where) =>
    person.run(
      `[...document.querySelectorAll(${JSON.stringify(where)})].filter(e=>e.getBoundingClientRect().width===8).map(e=>getComputedStyle(e).backgroundColor+(e.getAttribute('aria-label')??'')).join('|')`,
    );
  expect((await seen('.st-box .st-color')) === 'rgb(14, 159, 110)', 'no dot in the box');
  await shot(person, 'old-plan-colours');
  await person.press('거실, ');
  const inSheet = await seen('dialog[open] .st-color');
  expect(inSheet === 'rgb(14, 159, 110)초록|rgb(124, 58, 237)보라', `in the sheet: ${inSheet}`);
  await shot(person, 'old-area-colours');
  await person.press('닫기');
  for (const [now, next, where] of [
    ['9칸 표', '할 일 목록', '.st-area .st-color'],
    ['할 일 목록', '마인드맵', '.st-map .st-color'],
    ['마인드맵', '9칸 표', '.st-box .st-color'],
  ]) {
    await person.press(now);
    await person.press(next);
    await person.until(`document.querySelectorAll(${JSON.stringify(where)}).length > 0`);
    await shot(person, `old-colours-${next}`);
    if (next !== '마인드맵') continue;
    // Three areas: the centre is where their lines meet.
    const off = await person.run(
      `(()=>{const m=document.querySelector('.st-map').getBoundingClientRect();const c=document.querySelector('.st-map .is-centre').getBoundingClientRect();return Math.abs(c.top+c.height/2-m.top-m.height/2)})()`,
    );
    expect(off <= 1, `the centre is ${off}px off`);
  }
});
await check('Back closes the sheet on top and nothing else', async () => {
  const person = await browser.person();
  await signIn(person, old);
  await person.sees('부엌 할 일 1');
  await person.press('계획');
  await person.press('거실, ');
  await person.press('거실 할 일 2한 번');
  const open = () => person.run(`document.querySelectorAll('dialog[open]').length`);
  const tab = () => person.run(`document.querySelector('.st-tabs [aria-current]').textContent`);
  await person.until(`document.querySelectorAll('dialog[open]').length===2`);
  await wait(100);
  const address = await person.run('location.href');
  await person.run('history.back()');
  await wait(400);
  expect((await open()) === 1, `${await open()} sheets after the first Back`);
  await person.run('history.back()');
  await wait(400);
  expect((await open()) === 0, 'the area is still open');
  expect((await tab()) === '계획' && (await person.run('location.href')) === address, 'it left');
  // Closed by a button: nothing is left in the history that Back would stop at.
  await person.press('거실, ');
  await person.press('닫기');
  await wait(300);
  await person.press('9칸 표');
  await person.key('Escape');
  await wait(300);
  await person.press('이 계획 관리');
  await person.press('이름 고치기');
  await person.run('history.back()');
  await person.sees('복제하기');
  await person.key('Escape');
  await wait(300);
  await person.run('history.back()');
  await wait(400);
  expect((await tab()) === '오늘', `on ${await tab()} after Back`);
  // Another page after a sheet, and Back from it.
  await person.press('계획');
  await person.press('거실, ');
  await person.press('닫기');
  await person.press('설정');
  await person.until(`location.pathname==='/settings'`);
  await wait(300);
  await person.run('history.back()');
  await person.until(`!!document.querySelector('.st-tabs')`);
  expect((await tab()) === '계획', 'Back from the settings');
});
await check('everything done: another plan is offered', async () => {
  const user = await server.addUser('all-done@example.test');
  const { id } = await oldPlan(user);
  await server.db.query('delete from public.goal_repeat_rules where board_id = $1', [id]);
  const { rows } = await server.db.query(
    `select c.id from public.cells c where c.board_id = $1 and c.level = 'action' and c.goal_node_id is not null`,
    [id],
  );
  for (const { id: cell } of rows) {
    await server.rpc(user.id, 'update_progress', {
      p_cell_id: cell,
      p_progress_pct: 100,
      p_status: 'done',
      p_expected_pct: null,
      p_source: 'web',
      p_change_id: null,
    });
  }
  const person = await browser.person();
  await signIn(person, user);
  await person.sees('새 계획 만들기');
  await shot(person, 'old-all-done');
  await person.press('새 계획 만들기');
  await person.until(`location.pathname==='/new'`);
});
await check('a plan without a wish says its year once', async () => {
  const user = await server.addUser('no-wish@example.test');
  const { id } = await oldPlan(user, { title: '2027년', core: '2027년' });
  const person = await browser.person();
  await signIn(person, user, `/b/${id}`);
  await person.sees('하고 있는 일');
  const years = await person.run(
    `document.querySelector('main').innerText.match(/2027년/g).length`,
  );
  expect(years === 1, `${years} times`);
  await shot(person, 'old-no-wish');
});
await check('offline: both tabs are there, and what needs a connection says so', async () => {
  await me.go(`${APP}/`);
  await me.sees('부엌 할 일 1');
  await wait(500);
  await me.offline(true);
  await me.press('계획');
  await me.sees('하고 있는 일');
  await wait(300);
  await shot(me, 'old-plan-offline');
  await me.press('오늘');
  await me.press('부엌 할 일 1, 아직 안 했어요');
  await wait(300);
  await shot(me, 'old-today-offline');
  await me.offline(false);
  await wait(2500);
  expect(
    (await count('habit_checks', 'goal_node_id = $1', plan.goal('부엌 할 일 1'))) === 1,
    'the tick was not sent afterwards',
  );
});
await check('it does not load: said, and tried again', async () => {
  const person = await browser.person();
  state([/* nothing cut yet */]);
  await signIn(person, await server.addUser('broken@example.test'));
  await person.until(`!!document.querySelector('main textarea, main h1')`);
  state(['boards']);
  await person.go(`${APP}/`);
  await person.sees('불러오지 못했어요', 15000);
  await shot(person, 'load-failed');
  state([]);
  await person.press('다시 해 보기');
  await person.until(`!!document.querySelector('main textarea')`);
});
await check('a plan that is not there', async () => {
  const person = await browser.person();
  await signIn(person, old, `/b/00000000-0000-4000-8000-000000000009`);
  await person.until(`document.body.innerText.includes('홈')`);
  await shot(person, 'missing');
});

await check('a new plan: today, an item changed, stopped and begun', async () => {
  const user = await server.addUser('new@example.test');
  await newPlan(user, day(-1));
  const person = await browser.person();
  await signIn(person, user);
  await person.sees('물 한 잔');
  await shot(person, 'new-today');
  await person.press('산책 20분일주일에');
  await person.sees('할 일 고치기');
  await person.press('4번');
  await person.press('완료');
  await person.sees('일주일에 4번, 저녁');
  await person.press('산책 20분일주일에');
  await person.press('그만하기');
  await person.sees('나머지 62개는 계획에 있어요.');
  await person.press('계획');
  await person.press('몸, ');
  await shot(person, 'new-area');
  await person.press('스트레칭');
  await person.press('오늘부터 하기');
  await wait(400);
  if (await person.run(sheet)) await person.press('닫기');
  await shot(person, 'new-plan');
  await person.press('오늘');
  await person.sees('스트레칭');
});
await check('a new plan: the wish and one more item', async () => {
  const person = await browser.person();
  const user = [...server.state.users.values()].find(({ email }) => email === 'new@example.test');
  await signIn(person, user, '/?tab=plan');
  await person.press('몸을 챙기고 엄마와 여행 가기');
  await person.type('바라는 것', '몸을 돌보기');
  await person.press('완료');
  await person.sees('몸을 돌보기');
  await wait(400);
  await person.go(`${APP}/?tab=plan`);
  await person.sees('몸을 돌보기');
});

await check('many habits: one request counts all of their days', async () => {
  const user = await server.addUser('habits@example.test');
  const { id, goal } = await oldPlan(user);
  for (const name of ['부엌 할 일 2', '부엌 할 일 3', '거실 할 일 2', '옷장 할 일 1']) {
    await server.rpc(user.id, 'set_goal_repeat', {
      p_goal_id: goal(name),
      p_rule: { kind: 'daily' },
      p_effective_from: day(-3),
      p_source: 'web',
    });
    for (const back of [-2, -1]) {
      await server.db.query(
        `insert into public.habit_checks (user_id, board_id, goal_node_id, check_date, source) values ($1, $2, $3, $4, 'web')`,
        [user.id, id, goal(name), day(back)],
      );
    }
  }
  const person = await browser.person();
  await signIn(person, user, `/b/${id}`);
  await person.sees('2일');
  await wait(400);
  const asked = () =>
    server.state.calls.filter((call) => call.endsWith(' rest/habit_checks')).length;
  const before = asked();
  await person.go(`${APP}/b/${id}`);
  await person.sees('2일');
  await wait(600);
  // One for the week and one for the counts; the plan may be read twice.
  expect(asked() - before <= 4, `${asked() - before} requests`);
});
const lines = (selector) =>
  `(()=>{const e=[...document.querySelectorAll(${JSON.stringify(selector)})].map(x=>x.getBoundingClientRect());return new Set(e.map(b=>Math.round(b.top))).size})()`;
await check('320px: a week is one line, and nothing is past the edge', async () => {
  const user = [...server.state.users.values()].find(
    ({ email }) => email === 'habits@example.test',
  );
  const person = await browser.person({ width: 320, height: 700 });
  await signIn(person, user);
  await person.until(`!!document.querySelector('.st-mark')`);
  await wait(300);
  await shot(person, 'narrow-today');
  const over = `[...document.querySelectorAll('.st-card')].flatMap(card=>{const edge=card.getBoundingClientRect();return [...card.querySelectorAll('*')].filter(e=>{const b=e.getBoundingClientRect();return b.width&&(b.right>edge.right+.5||b.left<edge.left-.5)}).map(e=>e.className||e.tagName)})`;
  expect((await person.run(lines('.st-today-item:first-child .st-mark'))) === 1, 'the week wraps');
  expect((await person.run(over)).length === 0, `past the card: ${await person.run(over)}`);
  expect(await person.run(`document.documentElement.scrollWidth<=320`), 'the page is wider');
  const fresh = await server.addUser('narrow@example.test');
  await newPlan(fresh, day(-1));
  const other = await browser.person({ width: 320, height: 700 });
  await signIn(other, fresh);
  await other.press('산책 20분일주일에');
  for (const [chip, count] of [
    ['요일 정하기', 7],
    ['일주일에 몇 번', 6],
  ]) {
    await other.press(chip);
    const found = await other.run(
      `(()=>{const e=[...document.querySelectorAll('dialog[open] .st-circles button')].map(x=>x.getBoundingClientRect());const g=document.querySelector('dialog[open] .st-circles').getBoundingClientRect();const all=[...document.querySelectorAll('dialog[open] .st-circles > *')].map(x=>x.getBoundingClientRect());return{n:e.length,lines:new Set(e.map(b=>b.top)).size,low:Math.min(...e.map(b=>b.height)),in:all.every(b=>b.right<=g.right+.5)}})()`,
    );
    expect(
      found.n === count && found.lines === 1 && found.low >= 44 && found.in,
      `${chip}: ${JSON.stringify(found)}`,
    );
    await shot(other, `narrow-${count}`);
  }
});
await check('200% text: a percent is never broken', async () => {
  // Long names, which leave the percent as little room as there can be.
  for (const [name, long] of [
    ['거실', '거실과베란다와현관정리'],
    ['거실 할 일 1', '거실바닥을구석구석닦고정리하기'],
  ]) {
    await server.db.query('update public.goal_nodes set title = $2 where id = $1', [
      plan.goal(name),
      long,
    ]);
  }
  for (const width of [390, 320]) {
    const person = await browser.person({ width, text: 2 });
    await signIn(person, old, `/b/${plan.id}`);
    await person.sees('하고 있는 일');
    await wait(300);
    await shot(person, `large-plan-${width}`);
    const broken = await person.run(
      `[...document.querySelectorAll('main *')].filter(b=>!b.children.length&&/\\d%$/.test(b.textContent)&&b.checkVisibility()).filter(b=>{const r=document.createRange();r.selectNodeContents(b);return new Set([...r.getClientRects()].map(x=>Math.round(x.top))).size>1||b.getBoundingClientRect().right>innerWidth}).length`,
    );
    expect(broken === 0, `${broken} at ${width}`);
  }
});
await check('a save that fails keeps the sheet and the name, and can be left', async () => {
  const user = [...server.state.users.values()].find(
    ({ email }) => email === 'narrow@example.test',
  );
  const person = await browser.person();
  await signIn(person, user);
  const name = () => person.run(`document.querySelector('dialog[open] textarea')?.value`);
  const title = async () =>
    (
      await server.db.query(
        `select g.title from public.goal_nodes g join public.boards b on b.id = g.board_id where b.user_id = $1 and g.title like '산책%'`,
        [user.id],
      )
    ).rows[0].title;
  await person.press('산책 20분일주일에');
  await person.type('이름', '산책 40분');
  state(['upsert_cell', 'cells', 'goal_nodes', 'update_goal', 'rpc']);
  await person.press('완료');
  await person.sees('저장하지 못했어요');
  expect((await name()) === '산책 40분', 'the name is gone');
  await shot(person, 'new-edit-failed');
  await person.key('Escape');
  await person.until(`!${sheet}`);
  state([]);
  await person.press('산책 20분일주일에');
  await person.type('이름', '산책 40분');
  state(['rpc', 'cells', 'goal_nodes']);
  await person.press('완료');
  await person.sees('저장하지 못했어요');
  state([]);
  await person.press('완료');
  await person.until(`!${sheet}`);
  expect((await title()) === '산책 40분', 'not saved the second time');
  // Nothing in the name: "완료" says so, Escape and Back still get out.
  for (const leave of [() => person.key('Escape'), () => person.run('history.back()')]) {
    await person.press('산책 40분일주일에');
    await person.type('이름', '');
    await person.press('완료');
    await wait(100);
    expect(await person.run(sheet), 'closed with an empty name');
    await leave();
    await person.until(`!${sheet}`);
  }
  expect((await title()) === '산책 40분', 'the name was changed');
  // Back with a new name saves it.
  await person.press('산책 40분일주일에');
  await person.type('이름', '산책 한 시간');
  await person.run('history.back()');
  await person.until(`!${sheet}`);
  await person.sees('산책 한 시간');
  await wait(300);
  expect((await title()) === '산책 한 시간', 'Back lost the name');
});

function state(broken) {
  server.state.broken = broken;
}
if (me.problems.length) console.log('console:', me.problems.slice(0, 5));
await finish();
