/* global process */
// The switch off (the default): the first screens stay as they were, and the
// new tabs are there. Needs a build without NEXT_PUBLIC_START_FLOW:
// pnpm exec next start -H 127.0.0.1 -p 3124 (never without -H: see world.mjs)
// APP=http://localhost:3124 node apps/web/e2e/off.mjs [folder]
import { wait } from './browser.mjs';
import { APP, open } from './world.mjs';

const { server, browser, check, shot, oldPlan, signIn, finish } = await open(process.argv[2]);
const asked = () =>
  server.state.calls.filter((call) => /make-plan|start_plan|plan_starts/.test(call));

await check('a guest finds the screens from before', async () => {
  const guest = await browser.person();
  await guest.go(`${APP}/`);
  await wait(500);
  await shot(guest, 'off-root');
  if (await guest.has('뭘 하고 싶으세요?')) throw new Error('the new flow is on');
  await guest.go(`${APP}/signup`);
  await guest.sees('가입');
  await shot(guest, 'off-signup');
});
await check('someone without a plan makes one as before', async () => {
  const person = await browser.person();
  await signIn(person, await server.addUser('none@example.test'));
  await wait(1500);
  await shot(person, 'off-empty');
  if (await person.has('AI 없이 직접 적기')) throw new Error('the new flow is on');
});
await check('a plan has its tabs', async () => {
  const user = await server.addUser('tabs@example.test');
  await oldPlan(user);
  const person = await browser.person();
  await signIn(person, user);
  await person.sees('부엌 할 일 1');
  await person.press('계획');
  await person.sees('하고 있는 일');
  await person.press('새 계획 만들기');
  await wait(800);
  await shot(person, 'off-new');
});
await check('the legal text is the one of the sign-up that is on', async () => {
  const guest = await browser.person();
  await guest.go(`${APP}/privacy`);
  await guest.sees('수집하는 정보: 이름, 이메일 주소');
  if (await guest.has('이름은 묻지 않아요')) throw new Error('the text of the new sign-up');
});
await check('nothing that is not deployed is asked for', async () => {
  if (asked().length) throw new Error(asked().join(', '));
});
await finish();
