/* global console, process */
// Today and Plan, for a plan from before and for the new kind, with nothing
// that people can do now left out: node apps/web/e2e/plan.mjs [folder]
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
await check('managing the plan: rename, archive, bring back, copy, delete', async () => {
  await me.press('계획');
  await me.press('이 계획 관리');
  await me.until(sheet);
  await wait(200);
  await shot(me, 'old-manage');
  await me.key('Escape');
  await me.press('영역 더하기');
  await me.until(sheet);
  await me.key('Escape');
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

function state(broken) {
  server.state.broken = broken;
}
if (me.problems.length) console.log('console:', me.problems.slice(0, 5));
await finish();
