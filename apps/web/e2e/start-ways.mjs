/* global process, console */
// The other ways through the first flow: members, writing by hand, logging in,
// and every way it can fail. node apps/web/e2e/start-ways.mjs [folder]
// The app for it listens on this computer only (-H 127.0.0.1): see world.mjs.
import { wait } from './browser.mjs';
import { PASSWORD } from './server.mjs';
import { APP, open } from './world.mjs';

const { server, browser, check, shot, oldPlan, signIn, finish } = await open(process.argv[2]);
const { state } = server;
const LINE = '내년엔 몸 좀 챙기고 싶어';
const expect = (value, what) => {
  if (!value) throw new Error(what);
};
const field = (person) => person.run(`document.querySelector('main textarea').value`);
const boards = async (user) =>
  (await server.db.query('select title from public.boards where user_id = $1', [user.id])).rows;

// --- A member with a plan from before ---------------------------------------
const old = await server.addUser('member@example.test');
await oldPlan(old);
const me = await browser.person();
await check('new plan: another question, and a way back to the plan', async () => {
  await signIn(me, old);
  await me.sees('부엌 할 일 1');
  await me.press('계획');
  await me.press('새 계획 만들기');
  await me.sees('이번엔 뭘 하고 싶으세요?');
  await shot(me, '01-line-member');
  await me.press('닫기');
  await me.sees('부엌 할 일 1');
});
await check('the AI fails once, then again, then answers', async () => {
  state.ai = 'fail';
  state.aiMs = 100;
  await me.go(`${APP}/new`);
  await me.type('하고 싶은 것', LINE);
  await me.press('내 계획 만들기');
  await me.sees('계획을 만들지 못했어요');
  await me.sees('적은 글은 그대로 있어요.');
  await shot(me, '09-failed');
  await me.press('다시 만들기');
  await me.sees('지금은 AI가 바쁜가 봐요.');
  await shot(me, '09-failed-twice');
  state.ai = 'limit';
  await me.press('다시 만들기');
  await me.sees('오늘은 AI가 더 만들 수 없어요');
  await shot(me, '09-limit');
  await me.press('내일 할게요');
  await me.sees('부엌 할 일 1');
  await me.go(`${APP}/new`);
  await me.sees('적은 글은 저장해 뒀어요.');
  expect((await field(me)) === LINE, 'the line is gone');
  await shot(me, '01-line-kept');
});
await check('it does not understand: one question, then it makes the plan', async () => {
  state.ai = 'unclear';
  await me.press('내 계획 만들기');
  await me.sees('무엇부터 바꾸고 싶으세요?');
  await me.press('이대로 만들기');
  await me.sees('이 3개로 시작하기', 15000);
  await me.sees('지금 쓰는 ‘집 정리하기’와 함께 오늘 화면에 나와요.');
  await shot(me, '10-three-member');
});
await check('again: the same words are not sent, and the plan stays', async () => {
  state.ai = 'fail';
  await me.press('원하던 계획이');
  await me.sees('빼거나 더할 것을 이어서 적어 주세요.');
  await shot(me, '01-line-redo');
  await me.press('내 계획 만들기');
  await me.sees('글이 그대로예요.');
  await me.type('하고 싶은 것', `${LINE}, 영어도`);
  await me.press('내 계획 만들기');
  await me.sees('계획을 만들지 못했어요');
  await shot(me, '09-failed-redo');
  await me.press('보던 계획으로 돌아가기');
  await me.sees('이 3개로 시작하기');
  state.ai = 'ok';
});
await check('nothing chosen: the first three come back', async () => {
  await me.press('더 고르기');
  for (const name of ['물 한 잔', '산책 20분', '여권 새로 만들기']) await me.press(name);
  await me.sees('하나 이상 골라 주세요');
  await me.run('history.back()');
  await me.sees('하나는 있어야 해서 처음 3개로 되돌렸어요.');
});
await check('the period: from 1 January, and an end that comes earlier', async () => {
  await me.press('9칸 표');
  await me.press('9칸 표');
  await me.run(`[...document.querySelectorAll('main .st-row')].at(-1).click()`);
  await me.sees('언제부터 언제까지 할까요?');
  await me.press('1월 1일부터');
  await shot(me, '18-period-choice');
  await me.run(`(()=>{const s=document.querySelector('dialog[open] select');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'1');s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await me.press('완료');
  await me.sees('2027년 1월 31일까지');
  await me.sees('1월 1일부터 이 3개로 시작해요');
  await wait(200);
  await me.go(`${APP}/new`);
  await me.sees('1월 1일부터 이 3개로 시작해요');
});
await check('without a connection it says so and starts later', async () => {
  await me.offline(true);
  await me.press('이 3개로 시작하기');
  await me.sees('시작하지 못했어요.');
  await me.offline(false);
  await me.press('이 3개로 시작하기');
  await me.sees('부엌 할 일 1');
  await me.sees('물 한 잔');
  expect((await boards(old)).length === 2, 'not two plans');
  await shot(me, '13-today-two');
});
await check('ticks, an item and an area of the new plan', async () => {
  await me.press('물 한 잔, 아직 안 했어요');
  await me.sees('물 한 잔');
  await me.until(`!!document.querySelector('[aria-label="물 한 잔, 했어요"]')`);
  await wait(300);
  await me.go(`${APP}/`);
  await me.until(`!!document.querySelector('[aria-label="물 한 잔, 했어요"]')`);
});

// --- The connection goes while the plan is made -----------------------------
await check('the connection goes and comes back while making', async () => {
  const user = await server.addUser('offline@example.test');
  const person = await browser.person();
  await signIn(person, user);
  await person.sees('뭘 하고 싶으세요?');
  state.aiMs = 1500;
  await person.type('하고 싶은 것', LINE);
  await person.press('내 계획 만들기');
  await person.sees('계획을 만들고 있어요');
  await wait(300);
  await person.offline(true);
  await person.sees('연결이 끊겼어요');
  await shot(person, '09-offline');
  await person.offline(false);
  await person.sees('이 3개로 시작하기', 15000);
});
await check('leaving while it is made: it is there on coming back', async () => {
  const user = await server.addUser('away@example.test');
  const person = await browser.person();
  await signIn(person, user);
  await person.type('하고 싶은 것', LINE);
  await person.press('내 계획 만들기');
  await person.sees('계획을 만들고 있어요');
  await wait(300);
  await person.go('about:blank');
  await wait(1800);
  await person.go(`${APP}/`);
  await person.sees('이 3개로 시작하기', 6000);
});
await check('slow: it says so and offers writing by hand', async () => {
  const user = await server.addUser('slow@example.test');
  const person = await browser.person();
  await signIn(person, user);
  state.aiMs = 14000;
  await person.type('하고 싶은 것', LINE);
  await person.press('내 계획 만들기');
  await person.sees('조금 더 걸리고 있어요.', 14000);
  await shot(person, '09-slow');
  await person.press('직접 적기');
  await person.sees('할 일을 한 줄에 하나씩 적어 주세요');
  state.aiMs = 100;
});

// --- Writing by hand --------------------------------------------------------
await check('a guest writes by hand, logs in and it starts by itself', async () => {
  const user = await server.addUser('hand@example.test');
  const person = await browser.person();
  await person.go(`${APP}/`);
  await person.press('AI 없이 직접 적기');
  await person.sees('하나만 적어도 시작할 수 있어요');
  await shot(person, '12-manual-empty');
  await person.press('물 한 잔 매일');
  await person.press('산책 20분 주 3번');
  await person.type('할 일, 한 줄에 하나씩', '물 한 잔 매일\n산책 20분 주 3번\n여권 새로 만들기');
  await person.sees('얼마나 자주 할까요?');
  await shot(person, '12-manual');
  await person.press('여권 새로 만들기');
  await person.press('한 번만');
  await person.press('완료');
  await person.press('가입하고 3개로 시작하기');
  await person.sees('적어 둔 계획은 잘 가지고 있어요.');
  await person.press('로그인');
  await person.sees('로그인하면 적어 둔 할 일로 바로 시작해요.');
  await shot(person, '05-maillogin-hand');
  await person.type('이메일 주소', user.email);
  await person.type('비밀번호', 'wrong-one');
  await person.press('로그인하기');
  await person.sees('이메일이나 비밀번호가 맞지 않아요.');
  await shot(person, '05-maillogin-error');
  await person.press('비밀번호를 잊었어요');
  await person.sees('비밀번호를 다시 정하는 메일이 가요.');
  await person.type('비밀번호', PASSWORD);
  await person.key('Enter');
  await person.sees('여권 새로 만들기', 12000);
  await person.until(`!!document.querySelector('.st-tabs')`);
  expect((await boards(user)).length === 1, 'not one plan');
  await shot(person, '13-today-hand');
  // "오늘 미리 해도 돼요" is true: the evening before counts too.
  await person.press('물 한 잔, 아직 안 했어요');
  await person.until(`!!document.querySelector('[aria-label="물 한 잔, 했어요"]')`);
  await wait(500);
  const { rows } = await server.db.query(
    'select count(*)::int as n from public.habit_checks c join public.goal_nodes g on g.id = c.goal_node_id join public.boards b on b.id = g.board_id where b.user_id = $1',
    [user.id],
  );
  expect(rows[0].n === 1, 'the early tick was not saved');
  await shot(person, '13-today-hand-early');
  await person.press('계획');
  await shot(person, '14-plan-hand');
});
await check('more than five by hand: choose the first ones', async () => {
  const user = await server.addUser('many@example.test');
  const person = await browser.person();
  await signIn(person, user);
  await person.press('AI 없이 직접 적기');
  await person.type(
    '할 일, 한 줄에 하나씩',
    Array.from({ length: 9 }, (_, n) => `할 일 ${n + 1} 매일`).join('\n'),
  );
  await person.press('먼저 할 것 고르기');
  await person.sees('먼저 할 것을 골라요');
  await person.press('할 일 7');
  await shot(person, '11-pick-hand');
  await person.press('뒤로');
  await person.sees('이렇게 할게요');
  await person.press('먼저 할 것 고르기');
  await person.press('4개로 시작하기');
  await person.sees('나머지 5개는 계획에 있어요.');
});
await check('by hand next to an AI plan with eight areas: only these', async () => {
  const user = await server.addUser('both@example.test');
  const person = await browser.person();
  await signIn(person, user);
  await person.type('하고 싶은 것', LINE);
  await person.press('내 계획 만들기');
  await person.sees('이 3개로 시작하기', 15000);
  await person.press('원하던 계획이');
  await person.press('AI 없이 직접 적기');
  await person.sees('내가 적은 것만 쓰기');
  expect(!(await person.has('AI 계획에 더하기')), 'adding is offered');
  await shot(person, '12-manual-only');
  await person.type('할 일, 한 줄에 하나씩', '책 읽기 매일');
  await person.press('1개로 시작하기');
  await person.sees('책 읽기');
  const { rows } = await server.db.query('select 1 from public.plan_starts where user_id = $1', [
    user.id,
  ]);
  expect(rows.length === 0, 'the AI plan is left behind');
});

// --- Whose words, and the agreement -----------------------------------------
await check('words left by someone else: shown to nobody else, not sent', async () => {
  const [a, b] = [await server.addUser('a@example.test'), await server.addUser('b@example.test')];
  const person = await browser.person();
  await signIn(person, a);
  await person.type('하고 싶은 것', 'A의 비밀 이야기예요');
  await wait(100);
  await person.run(
    `(()=>{for (const c of document.cookie.split('; ')) document.cookie=c.split('=')[0]+'=; Max-Age=0; path=/'})()`,
  );
  await signIn(person, b);
  await person.sees('뭘 하고 싶으세요?');
  await wait(300);
  expect((await field(person)) === '', 'the words of A');
});
await check('signing out removes what was typed', async () => {
  const person = await browser.person();
  await signIn(person, await server.addUser('out@example.test'));
  await person.type('하고 싶은 것', '내 이야기예요');
  await wait(100);
  await person.go(`${APP}/settings`);
  await person.press('로그아웃');
  await wait(200);
  if (await person.run(`!!document.querySelector('dialog[open]')`)) await person.press('로그아웃');
  await person.sees('적은 글은 가입하면 저장되고');
  await wait(200);
  expect(!(await person.run(`localStorage.getItem('blueprint.start')`)), 'the draft is still here');
  expect((await field(person)) === '', 'the words are still here');
});
await check('no agreement on record: asked before anything is sent', async () => {
  const user = await server.addUser('agree@example.test', { agreed: false });
  const person = await browser.person();
  await person.go(`${APP}/`);
  await person.type('하고 싶은 것', LINE);
  await person.press('로그인');
  await person.type('이메일 주소', user.email);
  await person.type('비밀번호', PASSWORD);
  await person.press('로그인하기');
  await person.sees('이것만 확인해 주세요');
  await person.sees('두 가지에 모두 동의하면 누를 수 있어요.');
  await shot(person, '06-agree');
  const asked = () => state.calls.filter((call) => call.includes('make-plan')).length;
  const before = asked();
  await wait(200);
  expect(asked() === before, 'the words were sent');
  await person.press('이용약관 보기');
  await person.sees('지금 개발 중인 서비스예요');
  await person.press('닫기');
  await person.press('모두 동의해요');
  await person.press('동의하고 계획 만들기');
  await person.sees('이 3개로 시작하기', 15000);
});
await check('an address that is taken: nothing tells so', async () => {
  const user = await server.addUser('taken@gmail.com');
  const person = await browser.person();
  await person.go(`${APP}/signup`);
  await person.sees('가입하면 바로 계획을 적어요.');
  await person.type('이메일 주소', user.email);
  await person.type('비밀번호', 'another-password');
  await person.press('모두 동의해요');
  await person.press('가입하기');
  await person.sees('메일을 확인해 주세요');
  await person.press('이미 가입한 주소라면');
  await person.sees('다시 오셨네요');
});
await check('a login that ran out leads back to where it was', async () => {
  const person = await browser.person();
  await person.go(`${APP}/new`);
  await person.sees('다시 오셨네요');
  await shot(person, '04-login');
});
if (me.problems.length) console.log('console:', me.problems.slice(0, 5));
await finish();
