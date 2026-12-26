/* global process */
// Today and Plan of a plan that has just started, laid over the approved page
// (docs/design/flows/start.html): node apps/web/e2e/compare.mjs [folder]
// The app for it listens on this computer only (-H 127.0.0.1): see world.mjs.
import { openApproved } from './approved.mjs';
import { wait } from './browser.mjs';
import { APP, open } from './world.mjs';

const { server, browser, check, shot, signIn, finish } = await open(process.argv[2]);
/** 31 December 2026, in the evening, like the approved page. */
const EVENING = '2026-12-31T20:50:00+09:00';
server.state.now = EVENING;
server.state.aiMs = 50;
const STARTED = "S=fresh();ready();S.starting=0;S.back=[];S.started=1;S.time='21:03';";

/** They stand at the bottom of the window, which is higher than the drawn phone. */
const TABS = [
  'button 오늘',
  'button 계획',
  'text 오늘',
  'text 계획',
  'text 내일부터예요',
  'text 내일 아침에',
];

const person = await browser.person({ now: EVENING });
const laidOver = await openApproved(browser);
await check('the example plan starts', async () => {
  await signIn(person, await server.addUser('compare@example.test'));
  await person.type('하고 싶은 것', '내년엔 몸 좀 챙기고 엄마랑 여행도 가고 싶어');
  await person.press('내 계획 만들기');
  await person.sees('이 3개로 시작하기', 15000);
  await person.press('이 3개로 시작하기');
  await person.sees('내일부터예요', 9000);
  await wait(500);
});
// A browser cannot ring at eight: no question about it, and one line more on
// what to do instead (24px).
await check('as approved: today', async () => {
  await shot(person, 'compare-today');
  await laidOver(person, 'today', `${STARTED}S.scr='today';S.asked=2;`, TABS, 24);
});
await check('as approved: plan', async () => {
  await person.go(`${APP}/?tab=plan`);
  await person.sees('하고 있는 일');
  await wait(400);
  await shot(person, 'compare-plan');
  // Managing plans is only here: it stands below everything that is approved.
  await person.run(
    `(()=>{const h=[...document.querySelectorAll('main h2')].find(e=>e.textContent==='내 계획');h.nextElementSibling.style.display=h.style.display='none'})()`,
  );
  await laidOver(person, 'plan', `${STARTED}S.scr='plan';`, [...TABS, '인쇄']);
});
await finish();
