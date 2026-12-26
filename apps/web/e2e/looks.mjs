/* global process */
// Every screen in the dark, small, with double text, and wide: nothing sticks
// out, nothing is cut, everything can be pressed.
// node apps/web/e2e/looks.mjs [folder for pictures]
// The app for it listens on this computer only (-H 127.0.0.1): see world.mjs.
import { wait } from './browser.mjs';
import { APP, open } from './world.mjs';

const { server, browser, check, shot, oldPlan, newPlan, signIn, finish } = await open(
  process.argv[2],
);
server.state.aiMs = 50;
const day = new Date(Date.now() + 5 * 3600e3 - 864e5).toISOString().slice(0, 10);

const fits = `(()=>{const root=document.querySelector('dialog[open]')??document.documentElement;const out=[];
  if(root.scrollWidth>root.clientWidth)out.push('scrolls sideways');
  for(const e of root.querySelectorAll('*')){if(e.closest('svg,.sr-only,nextjs-portal')||!e.checkVisibility())continue;const b=e.getBoundingClientRect();
    if(b.width&&(b.right>innerWidth+.5||b.left<-.5))out.push('out: '+e.className+' '+e.textContent.slice(0,20));
    if(!e.children.length&&e.scrollWidth>e.clientWidth+1&&e.clientWidth&&!e.matches('input,select'))out.push('cut: '+e.className+' '+e.textContent.slice(0,20))}
  for(const e of root.querySelectorAll('button,select,a,input:not([type=range])')){const b=e.getBoundingClientRect();if(b.width&&!e.closest('.sr-only')&&(b.width<(innerWidth<360&&e.closest('.st-circles')?36:43.5)||b.height<43.5))out.push('small: '+e.className+' '+Math.round(b.width)+'x'+Math.round(b.height)+' '+(e.textContent||e.getAttribute('aria-label')||'').slice(0,20))}
  for(const e of root.querySelectorAll('button,a,input,textarea,select')){if(!e.checkVisibility())continue;
    const name=e.getAttribute('aria-label')||e.labels?.[0]?.textContent||e.textContent||(e.getAttribute('aria-labelledby')&&'x');if(!name?.trim())out.push('no name: '+e.outerHTML.slice(0,80))}
  // The owner saw it twice: nothing may stand right under the top edge (docs/design/writing.md).
  if(root===document.documentElement&&scrollY===0){const first=Math.min(...[...root.querySelectorAll('body *')].filter(e=>e.checkVisibility()&&!e.closest('.sr-only,nextjs-portal')&&(e.matches('svg')||[...e.childNodes].some(n=>n.nodeType===3&&n.data.trim()))).map(e=>{const r=document.createRange();r.selectNodeContents(e);const b=e.matches('svg')?e.getBoundingClientRect():r.getBoundingClientRect();return b.width?b.top:Infinity}));if(first<20)out.push('too close to the top: '+Math.round(first))}
  return [...new Set(out)]})()`;

const LOOKS = {
  dark: { width: 390, height: 844, dark: true },
  small: { width: 320, height: 640 },
  large: { width: 390, height: 844, text: 2 },
  middle: { width: 768, height: 900 },
  wide: { width: 1280, height: 860 },
};

async function way(look) {
  const { width, height, dark, text } = LOOKS[look];
  const see = (person, name) =>
    check(`${look} ${name}`, async () => {
      await wait(150);
      await shot(person, `${look}-${name}`);
      const wrong = await person.run(fits);
      if (wrong.length) throw new Error(wrong.slice(0, 6).join('\n    '));
    });
  const dress = async (person) => {
    await person.size(width, height);
    if (dark) await person.look({ dark });
    if (text) await person.setText(text);
  };

  const guest = await browser.person({ width, height });
  await dress(guest);
  await guest.go(`${APP}/`);
  await guest.sees('뭘 하고 싶으세요?');
  await see(guest, '01-line');
  await guest.type('하고 싶은 것', '내년엔 몸 좀 챙기고 싶어');
  await guest.press('가입하고 내 계획 만들기');
  await guest.sees('가입해 주세요');
  await see(guest, '04-join');
  await guest.go(`${APP}/login`);
  await guest.sees('로그인해 주세요');
  await see(guest, '05-login');

  const user = await server.addUser(`${look}@example.test`);
  const person = await browser.person({ width, height });
  await dress(person);
  await signIn(person, user);
  await person.sees('뭘 하고 싶으세요?');
  await person.press('AI 없이 직접 적기');
  await person.type('할 일, 한 줄에 하나씩', '물 한 잔 매일\n산책 20분 주 3번');
  await see(person, '12-manual');
  await person.press('뒤로');
  await person.type('하고 싶은 것', '내년엔 몸 좀 챙기고 싶어');
  await person.press('내 계획 만들기');
  await person.sees('이 3개로 시작하기', 15000);
  await see(person, '10-three');
  await person.press('산책 20분');
  await see(person, '16-edit');
  await person.press('완료');
  await person.press('더 고르기');
  await person.sees('더 할 일을 골라 주세요');
  await see(person, '11-pick');

  const now = await server.addUser(`${look}2@example.test`);
  await newPlan(now, day);
  await oldPlan(now, { full: true });
  const both = await browser.person({ width, height });
  await dress(both);
  await signIn(both, now);
  await both.sees('물 한 잔');
  await see(both, '13-today');
  await both.press('계획');
  await both.sees('하고 있는 일');
  await see(both, '14-plan');
  await both.run('scrollTo(0,1e6)');
  await see(both, '14-plan-end');
  await both.run('scrollTo(0,0)');
  // Large text has no room for a map: it is not offered there.
  if (!text) {
    await both.press('9칸 표');
    await both.press('마인드맵');
    await see(both, '14-plan-map');
  }
  await Promise.all([guest.close(), person.close(), both.close()]);
}
for (const look of Object.keys(LOOKS)) await check(`${look}: the way through`, () => way(look));
await finish();
