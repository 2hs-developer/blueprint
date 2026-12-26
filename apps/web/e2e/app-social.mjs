/* global process, URL */
// Simple login in the app, in its browser preview: the same screens and flow as
// on a phone, with a stand-in for the window that the phone opens.
//   cd apps/mobile, then with EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399
//   EXPO_PUBLIC_SUPABASE_ANON_KEY=local-test-key EXPO_PUBLIC_START_FLOW=on
//   EXPO_PUBLIC_LOGIN_PROVIDERS=kakao,google:
//   pnpm exec expo export --clear -p web --output-dir <folder>
// (without --clear the values of the export before can stay)
//   node apps/web/e2e/app-social.mjs <folder> [pictures]
// With NONE=1, for a folder made without the last value: nothing has changed.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { wait } from './browser.mjs';
import { PASSWORD } from './server.mjs';
import { open } from './world.mjs';

const folder = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png' };
const files = createServer(async (request, response) => {
  const path = normalize(new URL(request.url, 'http://x').pathname);
  const found = extname(path) ? await readFile(join(folder, path)).catch(() => null) : null;
  response.writeHead(200, {
    'content-type': found ? (TYPES[extname(path)] ?? 'application/octet-stream') : 'text/html',
  });
  response.end(found ?? (await readFile(join(folder, 'index.html'))));
});
await new Promise((done) => files.listen(3125, '127.0.0.1', done));
const APP = 'http://localhost:3125';

const { server, browser, check, shot, finish } = await open(process.argv[3]);
const { state } = server;
state.aiMs = 100;
const LINE = '내년엔 몸 좀 챙기고 싶어';
const expect = (value, what) => {
  if (!value) throw new Error(what);
};
const as = (id, email, verified = true) =>
  Object.assign(state.person, { id, email, verified, broken: false });
const plans = () => state.calls.filter((call) => call.endsWith('make-plan')).length;

/** The window of the phone: `blocked` cannot open, `closed` was closed by the person. */
const WINDOW = `(()=>{window.asked=null;window.blocked=false;
  window.open=(url)=>{if(window.blocked)return null;window.asked=url;window.shown={closed:false,close(){this.closed=true},focus(){}};return window.shown}})()`;
async function phone(options) {
  const me = await browser.person(options);
  await me.send('Page.addScriptToEvaluateOnNewDocument', { source: WINDOW });
  return me;
}
async function company(me, name, answer) {
  await me.run('window.asked=null');
  await me.press(`${name}로 계속하기`);
  await me.until('!!window.asked');
  await wait(100);
  if (answer === 'close') return me.run('window.shown.closed=true');
  await me.run(`fetch(window.asked,{mode:'no-cors'}).then(()=>fetch(window.asked.replace('/authorize','/callback')+'&say=1&answer=${answer}'))
    .then(r=>r.json()).then(({location:url})=>postMessage({url,expoSender:localStorage.getItem('ExpoWebBrowserRedirectHandle')},origin))`);
}
async function written(me, line = LINE) {
  await me.go(`${APP}/`);
  await me.until(`!!document.querySelector('textarea')`, 'the first field', 20000);
  await me.type('하고 싶은 것', line);
  await me.press('가입하고 내 계획 만들기');
  await me.sees('가입해 주세요');
}
async function agree(me) {
  await me.sees('이것만 확인해 주세요');
  await me.press('모두 동의해요');
  await me.press('동의하고 계획 만들기');
}

if (process.env.NONE) {
  await check('without a simple login nothing speaks of one', async () => {
    const me = await phone();
    const silent = async (where) => {
      const text = await me.run('document.body.innerText');
      expect(!/카카오|Google로|Google 계정|간편 로그인/.test(text), `${where}: ${text}`);
    };
    await server.addUser('app-plain@example.test');
    await written(me);
    await me.sees('가입하기');
    await silent('sign-up');
    await shot(me, 'app-none-join');
    await me.press('로그인');
    await me.sees('다시 오셨네요');
    await me.type('이메일 주소', 'app-plain@example.test');
    await me.type('비밀번호', 'wrong-password');
    await me.press('로그인하기');
    await me.sees('비밀번호를 잊었어요');
    await wait(500);
    await silent('login');
    await shot(me, 'app-none-login');
    await me.type('비밀번호', PASSWORD);
    await me.press('로그인하기');
    await me.sees('이 3개로 시작하기', 15000);
    for (const path of ['settings', 'settings/account/delete', 'legal/privacy']) {
      await me.go(`${APP}/${path}`);
      await wait(2500);
      await silent(path);
    }
  });
  files.close();
  await finish();
  process.exit();
}

await check('a new person: Kakao, agreement, plan', async () => {
  const me = await phone();
  as('a-new', 'app-new@example.test');
  const [before, mails] = [plans(), state.mails.length];
  await written(me);
  await shot(me, 'app-join');
  await company(me, '카카오', 'yes');
  await me.sees('이것만 확인해 주세요');
  await wait(400);
  await shot(me, 'app-agree');
  expect(
    state.asked.at(-1).code_challenge_method === 's256' &&
      state.asked.at(-1).scope === 'account_email',
    'asked for more, or without PKCE',
  );
  await me.press('닫기');
  await me.sees('가입해 주세요');
  expect(plans() === before, 'sent before the agreement');
  await me.press('카카오로 계속하기');
  await agree(me);
  await me.sees('이 3개로 시작하기', 15000);
  expect(plans() === before + 1 && state.mails.length === mails, 'not one plan, or a mail');
  await me.go(`${APP}/settings`);
  await me.sees('카카오 계정으로 로그인해요.', 15000);
  await shot(me, 'app-settings');
});
await check('a member with Google goes straight on', async () => {
  const me = await phone();
  await server.addUser('app-old@example.test');
  as('a-old', 'app-old@example.test');
  const before = state.users.size;
  await written(me);
  await me.press('로그인');
  await me.sees('다시 오셨네요');
  await shot(me, 'app-login');
  await company(me, 'Google', 'yes');
  await me.sees('이 3개로 시작하기', 15000);
  expect(state.users.size === before, 'a second account');
});
await check('stopped, closed, blocked, unconfirmed, and then by e-mail', async () => {
  const me = await phone();
  await written(me);
  await company(me, '카카오', 'no');
  await me.sees('카카오 로그인을 그만뒀어요.');
  await me.sees(LINE);
  await shot(me, 'app-stopped');
  await company(me, 'Google', 'close');
  await me.sees('Google 로그인을 그만뒀어요.');
  await me.run('window.blocked=true');
  await me.press('카카오로 계속하기');
  await me.sees('카카오 로그인 화면을 열 수 없어요.');
  await me.run('window.blocked=false');
  as('a-free', 'app-free@example.test', false);
  await company(me, '카카오', 'yes');
  await me.sees('카카오에 등록된 이메일이 아직 확인되지 않았어요.');
  await server.addUser('app-mail@example.test');
  await me.press('로그인');
  await me.press('이메일로 로그인하기');
  await me.sees('이메일로 로그인해 주세요');
  await me.type('이메일 주소', 'app-mail@example.test');
  await me.type('비밀번호', 'wrong-password');
  await me.press('로그인하기');
  await me.sees('카카오, Google로 가입했다면 그 방법으로 로그인해 주세요.');
  await me.type('비밀번호', PASSWORD);
  await me.press('로그인하기');
  await me.sees('이 3개로 시작하기', 15000);
});
await check('without an address, and never the words of another account', async () => {
  const me = await phone();
  as('a-none-1', null);
  await written(me);
  await company(me, '카카오', 'yes');
  await agree(me);
  await me.sees('이 3개로 시작하기', 15000);
  // The login is gone from the phone, the words are still there.
  await me.run(`localStorage.removeItem('bp-session')`);
  as('a-none-2', null);
  await me.go(`${APP}/login`);
  await me.sees('다시 오셨네요', 15000);
  await company(me, '카카오', 'yes');
  await me.sees('이것만 확인해 주세요');
  await me.press('모두 동의해요');
  await me.press('동의하고 시작하기');
  await me.sees('뭘 하고 싶으세요?', 15000);
  await wait(500);
  const text = await me.run(`document.querySelector('textarea').value`);
  expect(text === '', `the words of another account: ${text}`);
});
files.close();
await finish();
