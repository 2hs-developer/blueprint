/* global process, console */
// The first flow, from one line to a plan that has started, and what can go
// wrong on the way: node apps/web/e2e/start.mjs [folder for pictures]
// Needs a web app built or started with NEXT_PUBLIC_START_FLOW=1 against
// http://127.0.0.1:54399, listening on this computer only: next dev -H 127.0.0.1
// (see world.mjs).
import { openApproved } from './approved.mjs';
import { wait } from './browser.mjs';
import { PASSWORD } from './server.mjs';
import { APP, open } from './world.mjs';

const { server, browser, check, shot, finish } = await open(process.argv[2]);
const { state } = server;
const LINE = '내년엔 몸 좀 챙기고 엄마랑 여행도 가고 싶어';
/** 31 December 2026, in the evening, like the approved page. */
const EVENING = '2026-12-31T20:50:00+09:00';
state.now = EVENING;
const kept = (person) => person.run(`localStorage.getItem('blueprint.start') ?? ''`);

const guest = await browser.person({ now: EVENING, height: 800 });
const laidOver = await openApproved(browser);
/** A place that is off is its own failure: the way goes on. */
const sameAs = (person, name, ...rest) =>
  check(`as approved: ${name}`, () => laidOver(person, name, ...rest));

await check('a guest writes a line; too little is said kindly', async () => {
  await guest.go(`${APP}/`);
  await guest.sees('내년에 뭘 하고 싶으세요?');
  await shot(guest, '01-line');
  await sameAs(guest, 'line', 'S=fresh();setStart();');
  await guest.press('가입하고 내 계획 만들기');
  await guest.sees('한두 줄만 적어 주세요.');
  await guest.type('하고 싶은 것', '몸');
  await guest.press('가입하고 내 계획 만들기');
  await guest.sees('조금만 더 적어 주세요');
  await guest.type('하고 싶은 것', 'ㅁㄴㅇㄹㅁㄴ');
  await guest.press('가입하고 내 계획 만들기');
  await guest.sees('무엇부터 바꾸고 싶으세요?');
  await guest.press('몸');
  await shot(guest, '01-line-unclear');
});
await check('hard words open 109 and nothing is lost', async () => {
  await guest.type('하고 싶은 것', '요즘 죽고 싶어');
  await guest.press('가입하고 내 계획 만들기');
  await guest.sees('자살예방상담전화 109, 24시간');
  await shot(guest, '20-hard');
  await guest.press('글 고치기');
  if (!(await guest.run(`document.querySelector('main textarea').value`)).includes('요즘')) {
    throw new Error('the words are gone');
  }
});
await check('more than 200 letters move to writing by hand', async () => {
  const long = Array.from({ length: 24 }, (_, n) => `할 일 ${n} 매일 하기`).join(', ');
  await guest.type('하고 싶은 것', long);
  await guest.press('가입하고 내 계획 만들기');
  await guest.sees('200자까지 적을 수 있어요');
  await shot(guest, '01-line-over');
  await guest.press('그대로 옮기기');
  await guest.sees('가입하고 먼저 할 것 고르기');
  await shot(guest, '12-manual-moved');
  await guest.type('할 일, 한 줄에 하나씩', '');
  await guest.press('뒤로');
});
await check('signing up: three mistakes at once, then the mail', async () => {
  await guest.type('하고 싶은 것', LINE);
  await guest.press('가입하고 내 계획 만들기');
  await guest.sees('적어 둔 글은 잘 가지고 있어요.');
  await shot(guest, '03-mailjoin');
  await guest.press('가입하기');
  await guest.sees('이메일 주소를 다시 확인해 주세요.');
  await guest.sees('필수 항목에 동의하면 가입할 수 있어요.');
  await shot(guest, '03-mailjoin-error');
  await guest.press('개인정보 수집과 이용 보기');
  await guest.sees('모으는 정보');
  await guest.press('닫기');
  await guest.type('이메일 주소', 'new.person@naver.com');
  await guest.type('비밀번호', PASSWORD);
  await guest.press('모두 동의해요');
  await guest.press('가입하기');
  await guest.sees('메일을 확인해 주세요');
  await shot(guest, '07-mail');
  await sameAs(
    guest,
    'mail',
    `S=fresh({text:LINE,scr:'mail',email:'new.person@naver.com',back:['write','mailjoin']});setStart();`,
    // A second mail within a minute is refused, so it is not offered at once.
    ['다시', 'surface'],
  );
  await guest.press('메일에서 눌렀어요');
  await guest.sees('아직 확인이 안 됐어요.');
});
await check('Back and a reload keep the line', async () => {
  await guest.run('history.back()');
  await guest.sees('가입해 주세요');
  await guest.press('뒤로');
  await guest.sees('내년에 뭘 하고 싶으세요?');
  if (!(await guest.run(`document.querySelector('main textarea').value`)).includes('엄마랑')) {
    throw new Error('the line is gone');
  }
  await guest.press('가입하고 내 계획 만들기');
  await guest.type('비밀번호', PASSWORD);
  await guest.press('모두 동의해요');
  await guest.press('가입하기');
  await guest.sees('메일을 확인해 주세요');
});
await check('another browser that opens the mail only says where to go', async () => {
  const other = await browser.person({ now: EVENING });
  await other.go(`${APP}/auth/confirm`);
  await other.sees('가입이 끝났어요');
  await shot(other, '08-confirmed');
  await other.close();
});
await check('mail pressed: the plan is made by itself', async () => {
  server.confirm('new.person@naver.com');
  state.aiMs = 1500;
  await guest.press('메일에서 눌렀어요');
  await guest.sees('계획을 만들고 있어요');
  await shot(guest, '09-making');
  await sameAs(guest, 'making', `ready();S.scr='making';S.mk='';S.drop=0;`);
  await guest.sees('이 3개로 시작하기', 15000);
  await guest.sees('AI가 먼저 하기 좋은 것으로 골랐어요.');
  await shot(guest, '10-three');
  await sameAs(guest, 'three', 'ready();');
});
await check('the plan can be looked at in every shape and changed', async () => {
  await guest.press('9칸 표');
  await guest.press('할 일 목록');
  await guest.sees('계획 전체');
  await shot(guest, '10-three-list');
  await sameAs(guest, 'list', `ready();S.shape='list';`);
  await guest.press('할 일 목록');
  await guest.press('마인드맵');
  await shot(guest, '10-three-map');
  await sameAs(guest, 'map', `ready();S.shape='map';`);
  await guest.press('마인드맵');
  await guest.press('9칸 표');
  await guest.press('몸, 할 일 8개');
  await sameAs(guest, 'area', `ready();S.sheet=['area','몸'];`);
  await guest.press('닫기');
  await guest.press('산책 20분');
  await sameAs(guest, 'edit', `ready();S.sheet=['edit',S.items.find(i=>i.n==='산책 20분').id];`);
  await guest.press('완료');
  await guest.press('내일부터');
  await sameAs(guest, 'period', `ready();S.sheet=['period'];`);
  await guest.press('완료');
  await guest.press('더 고르기');
  await guest.sees('더 하고 싶은 걸 골라요');
  await sameAs(guest, 'pick', `ready();S.scr='pick';S.back=['start'];`);
  await guest.press('뒤로');
  await guest.press('바라는 것 고치기');
  await sameAs(guest, 'wish', `ready();S.sheet=['wish'];`);
  await guest.type('바라는 것', '몸을 돌보기');
  await guest.press('완료');
  await guest.press('몸, 할 일 8개');
  await shot(guest, '15-area');
  await guest.press('스트레칭');
  await guest.press('닫기');
  await guest.sees('이 4개로 시작하기');
  await guest.press('산책 20분');
  await shot(guest, '16-edit');
  await guest.press('매일');
  await guest.press('완료');
  await guest.press('내일부터');
  await shot(guest, '18-period');
  await guest.press('완료');
  await guest.press('더 고르기');
  await guest.sees('더 하고 싶은 걸 골라요');
  await shot(guest, '11-pick');
  await guest.press('뒤로');
  await guest.sees('이 4개로 시작하기');
  await wait(300);
  await guest.go(`${APP}/`);
  await guest.sees('이 4개로 시작하기');
  await guest.sees('몸을 돌보기');
});
await check('a start that fails says so; again makes one plan', async () => {
  state.broken = ['start_plan'];
  await guest.press('이 4개로 시작하기');
  await guest.sees('시작하지 못했어요.');
  await shot(guest, '10-three-failed');
  state.broken = [];
  await guest.press('이 4개로 시작하기');
  await guest.sees('12월 31일 목요일');
  await guest.sees('내일부터예요. 오늘 미리 해도 돼요.');
  await shot(guest, '13-today');
  const { rows } = await server.db.query('select count(*)::int as n from public.boards');
  if (rows[0].n !== 1) throw new Error(`${rows[0].n} plans`);
  if (await kept(guest)) throw new Error('the draft is still on the device');
});
await check('the plan tab of a new plan', async () => {
  // Not ticked here: for the server, whose clock is real, this day is still to come.
  await guest.press('계획');
  await guest.sees('하고 있는 일');
  await shot(guest, '14-plan');
});
if (guest.problems.length) console.log('console:', guest.problems.slice(0, 5));
await guest.close();
await finish();
