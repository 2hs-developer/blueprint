/* global process, console */
// Simple login with a stand-in for Kakao and Google (issue #13), with real
// clicks, and its screens laid over the approved page.
// node apps/web/e2e/social.mjs [folder]
// The app for it needs NEXT_PUBLIC_START_FLOW=1 and
// NEXT_PUBLIC_LOGIN_PROVIDERS=kakao,google, and listens on this computer only
// (-H 127.0.0.1): see world.mjs.
import { openApproved } from './approved.mjs';
import { wait } from './browser.mjs';
import { PASSWORD } from './server.mjs';
import { APP, open } from './world.mjs';

const { server, browser, check, shot, finish } = await open(process.argv[2]);
const { state } = server;
state.aiMs = 100;
const LINE = '내년엔 몸 좀 챙기고 엄마랑 여행도 가고 싶어';
const expect = (value, what) => {
  if (!value) throw new Error(what);
};
const box = (person) => person.run(`document.querySelector('main textarea')?.value ?? null`);
const kept = (person) => person.run(`JSON.parse(localStorage.getItem('blueprint.start'))`);
const made = () => state.calls.filter((call) => call.endsWith('make-plan')).length;
const users = () => state.users.size;
const as = (id, email, verified = true, broken = false) =>
  Object.assign(state.person, { id, email, verified, broken });

/** Writes the line and stands on "가입해 주세요". */
async function written(person, line = LINE) {
  await person.go(`${APP}/`);
  await person.type('하고 싶은 것', line);
  await person.press('가입하고 내 계획 만들기');
  await person.sees('가입해 주세요');
}
async function company(person, name, answer = '동의하고 계속하기') {
  await person.press(`${name}로 계속하기`);
  await person.sees('가짜');
  await person.press(answer);
}
async function agree(person) {
  await person.sees('이것만 확인해 주세요');
  await person.press('모두 동의해요');
  await person.press('동의하고');
}

await check('as approved: sign-up, login and the agreement over it', async () => {
  const laidOver = await openApproved(browser);
  // Only the two that are switched on; the approved page draws all four, with
  // letters where the logos are.
  const TWO = `if(!window.two){window.two=draw;window.draw=(...a)=>{two(...a);document.querySelectorAll('#ph .sns button').forEach(b=>/네이버|Apple/.test(b.textContent)&&b.remove());document.querySelectorAll('#ph .sns i').forEach(i=>i.textContent='')}}`;
  const me = await browser.person();
  await written(me);
  await wait(300);
  await shot(me, 'social-join');
  await laidOver(me, 'join', `${TWO}S=fresh({text:LINE,scr:'join',back:['write']});`);
  await me.press('로그인');
  await me.sees('다시 오셨네요');
  await wait(300);
  await shot(me, 'social-login');
  await laidOver(me, 'login', `${TWO}S=fresh({text:LINE,scr:'login',back:['write']});`);
  await me.run('history.back()');
  as('k-look', 'look@example.test');
  await company(me, '카카오');
  await me.sees('이것만 확인해 주세요');
  await wait(400);
  await shot(me, 'social-agree');
});

await check('a new person: Kakao, agreement, plan; no mail, no name asked for', async () => {
  const me = await browser.person();
  const [mails, plans] = [state.mails.length, made()];
  as('k-new', 'new@example.test');
  await written(me);
  await company(me, '카카오');
  await me.sees('이것만 확인해 주세요');
  await me.sees(LINE);
  expect(made() === plans, 'sent to the AI before the agreement');
  const asked = state.asked.at(-1);
  expect(asked.scope === 'account_email', `asked for ${asked.scope}`);
  expect(asked.code_challenge_method === 's256', 'no PKCE');
  // Closed: the screen below stays, and the same button asks again.
  await me.press('닫기');
  await me.sees('가입해 주세요');
  expect(made() === plans, 'sent although the sheet was closed');
  await me.press('카카오로 계속하기');
  await agree(me);
  await me.sees('이 3개로 시작하기', 15000);
  expect(made() === plans + 1, 'not made once');
  expect(state.mails.length === mails, 'a mail was sent');
  const draft = await kept(me);
  expect(draft.user_id && draft.email === 'new@example.test', 'the words have no owner');
  expect(!(await me.run('location.href')).includes('code='), 'the code is still in the address');
  await me.press('이 3개로 시작하기');
  await me.sees('물 한 잔', 9000);
  await me.go(`${APP}/settings`);
  await me.sees('카카오 계정으로 로그인해요.');
  expect(!(await me.has('비밀번호')), 'a password setting');
  await shot(me, 'social-settings');
  await me.go(`${APP}/settings/account/delete`);
  await me.press('모두 지워지고');
  await me.press('탈퇴하기');
  await me.sees('마지막으로 확인할게요');
  await me.press('탈퇴하기');
  await me.sees('뭘 하고 싶으세요?');
  expect((await kept(me)) === null, 'the words are still here');
});

await check('a member comes back with Google: straight on, asked only once', async () => {
  const me = await browser.person();
  as('k-member', 'member@example.test');
  const member = await server.addUser('member@example.test');
  const before = users();
  await written(me);
  await me.press('로그인');
  await me.sees('다시 오셨네요');
  await company(me, 'Google');
  await me.sees('이 3개로 시작하기', 15000);
  expect(users() === before, 'a second account');
  expect(state.asked.at(-1).scope === 'openid email', 'asked Google for more');
  // The password of before still works: one account with two ways.
  expect(member.providers.join() === 'email,google' && member.password === PASSWORD, 'not linked');
});

await check('someone else signed up with my address: their password is gone', async () => {
  const thief = await server.addUser('mine@example.test', {
    agreed: false,
    data: { terms_version: '2026-12-26' },
  });
  state.unconfirmed.add('mine@example.test');
  const me = await browser.person();
  as('k-mine', 'mine@example.test');
  await written(me);
  await company(me, '카카오');
  // Their agreement is not mine.
  await me.sees('이것만 확인해 주세요');
  expect(thief.password === null, 'the other password still works');
});

await check('stopped at the company: the same screen, the words, and another way', async () => {
  const me = await browser.person();
  await written(me);
  await company(me, '카카오', '취소');
  await me.sees('카카오 로그인을 그만뒀어요. 다른 방법으로도 할 수 있어요.');
  await me.sees(LINE);
  await me.sees('가입해 주세요');
  await wait(200);
  await shot(me, 'social-stopped');
  // Going on by e-mail is as if nothing had happened: the plan is made by itself.
  await server.addUser('second@example.test');
  await me.press('로그인');
  await me.press('이메일로 로그인하기');
  await me.type('이메일 주소', 'second@example.test');
  await me.type('비밀번호', PASSWORD);
  await me.press('로그인하기');
  await me.sees('이 3개로 시작하기', 15000);
});

await check('back with the button of the browser, and then it works', async () => {
  const me = await browser.person();
  as('k-back', 'back@example.test');
  await written(me);
  await me.press('Google로 계속하기');
  await me.sees('가짜');
  await me.run('history.back()');
  await me.sees('Google 로그인을 그만뒀어요.');
  await me.sees(LINE);
  await company(me, 'Google');
  await agree(me);
  await me.sees('이 3개로 시작하기', 15000);
});

await check('an error, an address nobody checked, and no connection', async () => {
  const me = await browser.person();
  as('k-bad', 'bad@example.test', true, true);
  await written(me);
  await company(me, '카카오');
  await me.sees('카카오 로그인이 되지 않았어요.');
  as('k-bad', 'free@example.test', false);
  await company(me, '카카오');
  await me.sees('카카오에 등록된 이메일이 아직 확인되지 않았어요.');
  await me.sees(LINE);
  await shot(me, 'social-unconfirmed');
  await me.offline(true);
  await me.press('카카오로 계속하기');
  await me.sees('인터넷에 연결되면 이어서 할 수 있어요.');
  await me.offline(false);
  // The code cannot be used: a wrong answer of the server on the way back.
  as('k-code', 'code@example.test');
  state.broken = ['/token'];
  await company(me, '카카오');
  await me.sees('카카오 로그인이 되지 않았어요.');
  state.broken = [];
  // An error that Supabase brings to the first page.
  await me.run(`sessionStorage.setItem('blueprint.trip',JSON.stringify({provider:'kakao',step:'join',
    from:'/?step=join',next:'/',words:{any:true,mine:true,leftBy:null,givenTo:null},at:Date.now()}))`);
  await me.go(`${APP}/?error=invalid_request&error_code=bad_oauth_state#error=invalid_request`);
  await me.sees('가입해 주세요');
  await me.sees('카카오 로그인이 되지 않았어요.');
  expect(!(await me.run('location.href')).includes('error'), 'the error is in the address');
});

await check('no address given: an account of its own, never mixed with another', async () => {
  const me = await browser.person();
  as('k-none-1', null);
  await written(me);
  await company(me, '카카오');
  await agree(me);
  await me.sees('이 3개로 시작하기', 15000);
  await me.go(`${APP}/settings`);
  await me.sees('이메일 주소를 받지 않은 계정이에요.');
  // The login runs out; the next person has no address either.
  await me.send('Network.clearBrowserCookies');
  as('k-none-2', null);
  await me.go(`${APP}/login`);
  await company(me, '카카오');
  await agree(me);
  await me.sees('뭘 하고 싶으세요?');
  await wait(300);
  expect((await box(me)) === '', `the words of another account: ${await box(me)}`);
});

await check('words typed for another account stay with it', async () => {
  const me = await browser.person();
  await written(me, '이 글은 남의 것이에요. 운동하고 싶어요');
  await me.press('이메일로 가입하기');
  await me.type('이메일 주소', 'first@example.test');
  await me.type('비밀번호', PASSWORD);
  await me.press('모두 동의해요');
  await me.press('가입하기');
  await me.sees('메일을 확인해 주세요');
  // Another visit, another person.
  await server.addUser('visitor@example.test');
  as('k-visitor', 'visitor@example.test');
  const plans = made();
  await me.go(`${APP}/login`);
  await company(me, '카카오');
  await me.sees('뭘 하고 싶으세요?');
  await wait(300);
  expect((await box(me)) === '', 'the words of another person');
  expect(made() === plans, 'made a plan of the words of another person');
});

await check('e-mail login names only what is there', async () => {
  const me = await browser.person();
  await me.go(`${APP}/login`);
  await me.press('이메일로 로그인하기');
  await me.type('이메일 주소', 'nobody@example.test');
  await me.type('비밀번호', 'wrong-password');
  await me.press('로그인하기');
  await me.sees('카카오, Google로 가입했다면 그 방법으로 로그인해 주세요.');
  await me.press('다른 방법으로 로그인하기');
  await me.sees('다시 오셨네요');
});

await check('members, the notice and other sizes', async () => {
  const me = await browser.person({ dark: true });
  await me.go(`${APP}/login`);
  await me.sees('카카오로 계속하기');
  await wait(300);
  await shot(me, 'social-login-dark');
  await me.go(`${APP}/privacy`);
  await me.sees('간편 로그인: 카카오나 Google로 로그인하면');
  const small = await browser.person({ width: 320, height: 640, text: 2 });
  await written(small);
  expect(
    await small.run('document.documentElement.scrollWidth <= innerWidth'),
    'wider than the window',
  );
  await shot(small, 'social-join-large');
  // Opened by hand, with nothing to come back from.
  await me.go(`${APP}/auth/return`);
  await me.sees('뭘 하고 싶으세요?');
  await server.addUser('in@example.test');
  await me.go(`${APP}/login?step=maillogin`);
  await me.type('이메일 주소', 'in@example.test');
  await me.type('비밀번호', PASSWORD);
  await me.press('로그인하기');
  await me.sees('뭘 하고 싶으세요?');
  await me.go(`${APP}/auth/return?code=not-mine`);
  await me.sees('뭘 하고 싶으세요?');
  if (me.problems.length) console.log(`      console: ${me.problems.join(' | ').slice(0, 300)}`);
});
await finish();
