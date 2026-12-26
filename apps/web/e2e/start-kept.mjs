/* global process */
// What must never get lost or reach the wrong person in the first flow: answers
// that do not arrive, two tabs, another account, an old agreement.
// node apps/web/e2e/start-kept.mjs [folder]
// The app for it listens on this computer only (-H 127.0.0.1): see world.mjs.
import { wait } from './browser.mjs';
import { PASSWORD } from './server.mjs';
import { APP, open } from './world.mjs';

const { server, browser, check, shot, newPlan, signIn, finish } = await open(process.argv[2]);
const { state } = server;
state.aiMs = 50;
const LINE = '내년엔 몸 좀 챙기고 엄마랑 여행도 가고 싶어';
const HAND = '할 일, 한 줄에 하나씩';
const expect = (value, what) => {
  if (!value) throw new Error(what);
};
const query = async (sql, ...values) => (await server.db.query(sql, values)).rows;
const field = (person) => person.run(`document.querySelector('main textarea')?.value ?? ''`);
const boards = (user) =>
  query('select id, title from public.boards where user_id = $1 order by created_at', user.id);
const titles = async (user) =>
  (
    await query(
      `select g.title from public.goal_nodes g join public.boards b on b.id = g.board_id
       where b.user_id = $1 and g.level = 'action' order by g.title`,
      user.id,
    )
  ).map(({ title }) => title);
const draftOf = async (user) =>
  (await query('select * from public.plan_starts where user_id = $1', user.id))[0];
const makes = () => state.calls.filter((call) => call.includes('make-plan')).length;
/** What the main button says depends on the count: found by its end. */
const start = (person) =>
  person.run(
    `[...document.querySelectorAll('main button')].find(b=>/개로 시작하기$/.test(b.innerText.trim())).click()`,
  );
let number = 0;
const someone = async (options) => {
  number += 1;
  const user = await server.addUser(`kept${number}@example.test`, options);
  return user;
};
/** Signed in, with a plan of the AI that waits to be started. */
const withDraft = async (options = {}) => {
  const user = await someone();
  const person = await browser.person(options);
  await signIn(person, user);
  await person.type('하고 싶은 것', LINE);
  await person.press('내 계획 만들기');
  await person.sees('이 3개로 시작하기', 15000);
  return { user, person };
};
const signOutBehind = (person) =>
  person.run(
    `(()=>{for (const c of document.cookie.split('; ')) document.cookie=c.split('=')[0]+'=; Max-Age=0; path=/'})()`,
  );

// --- Answers that do not arrive ---------------------------------------------
await check('by hand, the answer is lost: the same lines make no second plan', async () => {
  const user = await someone();
  const person = await browser.person();
  await signIn(person, user);
  await person.press('AI 없이 직접 적기');
  await person.type(HAND, '물 한 잔 매일\n책 읽기');
  state.lost = ['start_plan'];
  await start(person);
  await person.sees('시작하지 못했어요.');
  state.lost = [];
  await start(person);
  await person.until(`!!document.querySelector('.st-tabs')`);
  expect((await boards(user)).length === 1, 'two plans');
});
await check('... and other lines afterwards are a plan of their own', async () => {
  const user = await someone();
  const person = await browser.person();
  await signIn(person, user);
  await person.press('AI 없이 직접 적기');
  await person.type(HAND, '물 한 잔 매일\n책 읽기');
  state.lost = ['start_plan'];
  await start(person);
  await person.sees('시작하지 못했어요.');
  state.lost = [];
  await person.go(`${APP}/new?step=manual`);
  await person.until(`!!document.querySelector('main textarea')`);
  await wait(300);
  await person.type(HAND, '그림 그리기 매일');
  await start(person);
  await person.until(`!!document.querySelector('.st-tabs')`);
  expect((await boards(user)).length === 2, `${(await boards(user)).length} plans`);
  const found = await titles(user);
  expect(found.includes('그림 그리기') && found.includes('책 읽기'), found.join());
});
await check('refused twice next to an older plan with the same item: the lines stay', async () => {
  const user = await someone();
  const person = await browser.person();
  await signIn(person, user);
  await person.press('AI 없이 직접 적기');
  await person.type(HAND, '물 한 잔 매일\n책 읽기');
  await start(person);
  await person.until(`!!document.querySelector('.st-tabs')`);
  await person.go(`${APP}/new?step=manual`);
  await person.until(`!!document.querySelector('main textarea')`);
  await wait(300);
  await person.type(HAND, '책 읽기');
  state.refused = ['start_plan'];
  for (let turn = 0; turn < 3; turn += 1) {
    await start(person);
    await person.sees('시작하지 못했어요.');
    await wait(500);
    expect((await field(person)) === '책 읽기', 'the lines are gone');
  }
  // Also after a reload, and then they do become a plan.
  await person.go(`${APP}/new?step=manual`);
  await person.until(`document.querySelector('main textarea')?.value === '책 읽기'`);
  await start(person);
  await person.sees('시작하지 못했어요.');
  expect((await field(person)) === '책 읽기', 'the lines are gone after a reload');
  state.refused = [];
  await start(person);
  await person.until(`!!document.querySelector('.st-tabs')`);
  expect((await boards(user)).length === 2, 'not two plans');
});
await check('the answer is lost, then a refusal: the plan that was made is found', async () => {
  const user = await someone();
  const person = await browser.person();
  await signIn(person, user);
  await person.press('AI 없이 직접 적기');
  await person.type(HAND, '물 한 잔 매일\n책 읽기');
  state.lost = ['start_plan'];
  await start(person);
  await person.sees('시작하지 못했어요.');
  state.lost = [];
  // As on the next day: the same number with another first day.
  state.refused = ['start_plan'];
  await start(person);
  await person.until(`!!document.querySelector('.st-tabs')`);
  expect((await boards(user)).length === 1, 'not one plan');
  expect(!(await person.run(`localStorage.getItem('blueprint.start')`)), 'the lines are left');
});
await check('the AI plan, the answer is lost: again leads to the one plan', async () => {
  const { user, person } = await withDraft();
  state.lost = ['start_plan'];
  await start(person);
  await person.sees('시작하지 못했어요.');
  state.lost = [];
  await start(person);
  await person.until(`!!document.querySelector('.st-tabs')`);
  expect((await boards(user)).length === 1, 'two plans');
});
await check('a rename that could not be saved goes with the next save', async () => {
  const { user, person } = await withDraft();
  await person.press('산책 20분');
  await person.sees('할 일 고치기');
  await person.type('이름', '산책 40분');
  state.broken = ['plan_starts'];
  await person.press('완료');
  await person.sees('산책 40분');
  await wait(300);
  const text = async () => JSON.stringify((await draftOf(user)).draft);
  expect(!(await text()).includes('산책 40분'), 'it was saved, so this checks nothing');
  state.broken = [];
  await person.press('더 고르기');
  await person.press('스트레칭');
  await wait(500);
  expect((await text()).includes('산책 40분'), 'the rename is lost');
  expect((await draftOf(user)).picks.length === 4, 'the pick is lost');
});

// --- Two tabs ---------------------------------------------------------------
await check('two tabs: a pick does not undo the rename of the other', async () => {
  const { user, person } = await withDraft();
  const other = await browser.person();
  await signIn(other, user);
  await other.sees('이 3개로 시작하기', 15000);
  await other.press('산책 20분');
  await other.type('이름', '산책 40분');
  await other.press('완료');
  await wait(400);
  await person.press('더 고르기');
  await person.press('스트레칭');
  await wait(600);
  const row = await draftOf(user);
  expect(JSON.stringify(row.draft).includes('산책 40분'), 'the rename is undone');
  expect(row.picks.length === 4, 'the pick is lost');
  await person.sees('산책 40분');
  await start(person);
  await person.until(`!!document.querySelector('.st-tabs')`);
  expect((await titles(user)).includes('산책 40분'), 'started with the old name');
});
await check('two tabs: started in one, the other leads to it', async () => {
  const { user, person } = await withDraft();
  const other = await browser.person();
  await signIn(other, user);
  await other.sees('이 3개로 시작하기', 15000);
  await start(other);
  await other.until(`!!document.querySelector('.st-tabs')`);
  await start(person);
  await person.until(`!!document.querySelector('.st-tabs')`);
  expect((await boards(user)).length === 1, 'two plans');
});

// --- Whose words ------------------------------------------------------------
for (const reload of [false, true]) {
  await check(`signs up as one, logs in as another${reload ? ' later' : ''}`, async () => {
    const user = await someone();
    const person = await browser.person();
    await person.go(`${APP}/`);
    await person.type('하고 싶은 것', LINE);
    await person.press('가입하고 내 계획 만들기');
    await person.type('이메일 주소', `first${reload}@example.test`);
    await person.type('비밀번호', PASSWORD);
    await person.press('모두 동의해요');
    await person.press('가입하기');
    await person.sees('메일을 확인해 주세요');
    if (reload) {
      await person.go(await person.run('location.href'));
      await person.until(`!!document.querySelector('input[type=password]')`);
      await wait(300);
    } else await person.press('이미 가입한 주소라면');
    const before = makes();
    await person.type('이메일 주소', user.email);
    await person.type('비밀번호', PASSWORD);
    await person.press('로그인하기');
    await person.sees('뭘 하고 싶으세요?', 9000);
    await wait(500);
    expect(makes() === before && !(await draftOf(user)), 'sent without a press');
    const line = await field(person);
    // In one visit it is one person with two addresses; later it may be anyone.
    expect(line === (reload ? '' : LINE), `the field holds: ${line}`);
    if (reload) return;
    await shot(person, 'kept-unclaimed');
    await person.press('내 계획 만들기');
    await person.sees('이 3개로 시작하기', 15000);
  });
}
await check('the login runs out: a guest does not see the words, the member does', async () => {
  const user = await someone();
  const person = await browser.person();
  await signIn(person, user);
  await person.type('하고 싶은 것', '나만의 이야기예요');
  await wait(300);
  await signOutBehind(person);
  await person.go(`${APP}/`);
  await person.sees('가입하고 내 계획 만들기');
  await wait(300);
  expect((await field(person)) === '', 'the guest sees them');
  await signIn(person, user);
  await person.sees('뭘 하고 싶으세요?');
  await wait(500);
  expect((await field(person)) === '나만의 이야기예요', 'the member lost them');
});

// --- Making again -----------------------------------------------------------
await check('making again keeps the changed line', async () => {
  const { person } = await withDraft();
  const more = `${LINE}, 여행은 빼고`;
  await person.press('원하던 계획이');
  await person.type('하고 싶은 것', more);
  await wait(200);
  await person.press('보던 계획으로');
  await person.sees('이 3개로 시작하기');
  await person.press('원하던 계획이');
  await wait(200);
  expect((await field(person)) === more, `after going back: ${await field(person)}`);
  await person.go(`${APP}/new`);
  await person.sees('이 3개로 시작하기', 15000);
  await person.press('원하던 계획이');
  await wait(200);
  expect((await field(person)) === more, `after a reload: ${await field(person)}`);
});
await check('Back with a new name in the sheet saves it', async () => {
  const { user, person } = await withDraft();
  await person.press('산책 20분');
  await person.type('이름', '산책 한 시간');
  await person.run('history.back()');
  await person.until(`!document.querySelector('dialog[open]')`);
  await person.sees('산책 한 시간');
  await person.sees('이 3개로 시작하기');
  await wait(400);
  expect(JSON.stringify((await draftOf(user)).draft).includes('산책 한 시간'), 'not saved');
});

// --- A server that is away --------------------------------------------------
await check('unknown is not none: another plan while the server is away', async () => {
  const user = await someone();
  await newPlan(user, new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10));
  const person = await browser.person();
  await signIn(person, user);
  await person.sees('물 한 잔');
  await person.press('계획');
  for (const broken of [['rest/v1/boards'], ['plan_starts']]) {
    state.broken = broken;
    await person.press('새 계획 만들기');
    await person.sees('불러오지 못했어요', 15000);
    expect(!(await person.has('하고 싶으세요?')), 'an empty page is shown');
    expect(!(await person.has('연결')), 'it blames the connection');
    await shot(person, `kept-unknown-${broken[0].replace(/\W/g, '')}`);
    await person.press('다시 해 보기');
    await person.sees('불러오지 못했어요', 15000);
    state.broken = [];
    await person.press('닫기');
    await person.until(`location.pathname==='/'&&!!document.querySelector('.st-tabs')`);
    await person.press('계획');
  }
  state.broken = ['plan_starts'];
  await person.press('새 계획 만들기');
  await person.sees('불러오지 못했어요', 15000);
  state.broken = [];
  await person.press('다시 해 보기');
  await person.sees('이번엔 뭘 하고 싶으세요?');
});
await check('a server error is not called a lost connection', async () => {
  const { user, person } = await withDraft();
  const calm = async (who, where) => {
    await wait(1200);
    expect(!(await who.has('연결')), `${where} blames the connection`);
  };
  state.broken = ['start_plan'];
  await start(person);
  await person.sees('시작하지 못했어요.');
  await calm(person, 'the start');
  state.broken = ['auth/v1'];
  const guest = await browser.person();
  await guest.go(`${APP}/login`);
  await guest.type('이메일 주소', user.email);
  await guest.type('비밀번호', PASSWORD);
  await guest.press('로그인하기');
  await calm(guest, 'the login');
  await shot(guest, 'kept-login-error');
  await guest.go(`${APP}/signup`);
  await guest.type('이메일 주소', 'nobody@example.test');
  await guest.type('비밀번호', PASSWORD);
  await guest.press('모두 동의해요');
  await guest.press('가입하기');
  await calm(guest, 'the sign-up');
  state.broken = [];
  await guest.offline(true);
  await guest.press('가입하기');
  await guest.sees('연결');
});

// --- 1 January --------------------------------------------------------------
await check('1 January here; another device has the dates as they were made', async () => {
  state.now = '2026-12-26T21:00:00+09:00';
  const at = { now: state.now };
  const { user, person } = await withDraft(at);
  const dates = async () =>
    (await draftOf(user)).draft.areas
      .flatMap((area) => area.items.map((item) => item.due_date))
      .join();
  const before = await dates();
  const shown = `[...document.querySelectorAll('main .st-row')].map(e=>e.innerText.replace(/\\s+/g,' ')).join('|')`;
  const usual = await person.run(shown);
  await person.press('내일부터');
  await person.press('1월 1일부터');
  await person.press('완료');
  await person.sees('1월 1일부터 이 3개로 시작해요');
  const moved = await person.run(shown);
  expect(moved !== usual, 'the dates on the screen did not move');
  await wait(400);
  expect((await dates()) === before, 'the dates on the server moved');
  const other = await browser.person(at);
  await signIn(other, user);
  await other.sees('이 3개로 시작하기', 15000);
  expect((await other.run(shown)) === usual, 'the other device shows moved dates');
  await person.go(`${APP}/new`);
  await person.sees('1월 1일부터 이 3개로 시작해요');
  expect((await person.run(shown)) === moved, 'a reload changes them');
  await start(person);
  await person.until(`!!document.querySelector('.st-tabs')`);
  const [board] = await query(
    'select period_start::text as day from public.boards where user_id = $1',
    user.id,
  );
  expect(board.day === '2027-01-01', `starts on ${board.day}`);
  state.now = null;
});

// --- The agreement ----------------------------------------------------------
await check('agreed to older words: asked, and the text is kept', async () => {
  const user = await someone({ agreed: false, data: { terms_agreed_at: '2026-12-01T00:00:00Z' } });
  const person = await browser.person();
  await signIn(person, user);
  await person.type('하고 싶은 것', LINE);
  await person.press('내 계획 만들기');
  await person.sees('이것만 확인해 주세요');
  expect(makes() === 0 || !(await draftOf(user)), 'the words were sent');
  // Agreeing fails: said here, once, and nothing is asked for in a circle.
  state.broken = ['agree_to_terms'];
  await person.press('모두 동의해요');
  await person.press('동의하고 계획 만들기');
  await wait(800);
  await shot(person, 'kept-agree-failed');
  await person.sees('이것만 확인해 주세요');
  const tries = state.calls.filter((call) => call.includes('agree_to_terms')).length;
  await wait(800);
  expect(
    state.calls.filter((call) => call.includes('agree_to_terms')).length === tries,
    'it keeps trying',
  );
  expect(!(await draftOf(user)), 'the words were sent');
  state.broken = [];
  await person.press('동의하고 계획 만들기');
  await person.sees('이 3개로 시작하기', 15000);
  expect((await draftOf(user)).line === LINE, 'the words changed');
});
await check('agreed at sign-up to the words of today: not asked again', async () => {
  const person = await browser.person();
  await person.go(`${APP}/`);
  await person.type('하고 싶은 것', LINE);
  await person.press('가입하고 내 계획 만들기');
  await person.type('이메일 주소', 'fresh@example.test');
  await person.type('비밀번호', PASSWORD);
  await person.press('모두 동의해요');
  await person.press('가입하기');
  await person.sees('메일을 확인해 주세요');
  const user = state.users.get('fresh@example.test');
  expect(/^\d{4}-\d\d-\d\d$/.test(user.data.terms_version), 'the version is not sent');
  expect(!('name' in user.data), 'a name is sent');
  server.confirm(user.email);
  await person.press('메일에서 눌렀어요');
  await person.sees('이 3개로 시작하기', 20000);
  const [profile] = await query(
    'select agreed_version from public.profiles where user_id = $1',
    user.id,
  );
  expect(profile.agreed_version === user.data.terms_version, 'not on record');
});
await check('the server wants the agreement when it starts: asked there', async () => {
  const { user, person } = await withDraft();
  const forget = () =>
    query(
      'update public.profiles set agreed_version = null, agreed_at = null where user_id = $1',
      user.id,
    );
  await forget();
  await start(person);
  await person.sees('이것만 확인해 주세요');
  await shot(person, 'kept-agree-start');
  await person.press('모두 동의해요');
  await person.run(
    `[...document.querySelectorAll('dialog[open] button')].find(b=>/^동의하고/.test(b.innerText.trim())).click()`,
  );
  await person.until(`!!document.querySelector('.st-tabs')`, 'the plan', 9000);
  expect((await boards(user)).length === 1, 'not one plan');
});
await finish();
