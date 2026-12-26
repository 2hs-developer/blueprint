import type { RepeatRuleInput } from '@blueprint/shared-types';

// Reads a repeat from a Korean goal title: "매일 스트레칭하기", "주 3회 달리기".
//
// A wrong repeat is worse than none (D-50): it hides a one-off goal behind
// daily checks. So a title is refused as soon as anything in it is unclear,
// and only what is left is matched against a few explicit forms:
//
//   every day     매일, 날마다, 아침마다, 매끼, "하루 30분", "1일 1식"
//   N per week    주 3회, 주 세 번, 일주일에 두 번, 매주 (= once)
//   weekdays      평일, 매주 월수금, 토요일마다, 토·일
//
// 주말 is once a week unless it says how often: a hike on one of the two days
// is all of it, not half.
//
// "아침 7시에 일어나기" and the like sound daily but do not say so: null.

const NATIVE = ['한', '두', '세', '네', '다섯', '여섯', '일곱'];
const SINO = ['일', '이', '삼', '사', '오', '육', '칠'];
const DAYS = '월화수목금토일';

/** Any amount, for spotting one; its value is not needed. */
const NUM = String.raw`(?:\d+(?:[.,]\d+)*|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|스무|[일이삼사오육칠팔구십백천]+)`;
/** What is counted in a day. Money and calories are left out: those are limits. */
const PER_DAY_UNIT =
  '(?:시간|분|회|번|쪽|페이지|장|잔|컵|리터|ml|l|개|끼|만\\s?보|천\\s?보|보|걸음|킬로|km|문제|단어|줄|문장|곡|편|챕터|세트|알|권|바퀴|가지|식|커밋|팩|글|포스팅)';

/** Titles with any of these never repeat, whatever else they say. */
const REFUSED: readonly RegExp[] = [
  // Limits: "하루 1잔만", "월 4회 이하로", "하루 만에".
  /이하|이내|미만|최대|넘지|넘기지|안에|까지만|하루\s?만에/,
  new RegExp(`${NUM}\\s?[가-힣a-z]{1,3}만(?=\\s|$)`, 'i'),
  // A new amount instead of a habit: "주 1회로 줄이기", "주 3회로".
  new RegExp(`${NUM}\\s?[가-힣a-z]{1,3}?(?:으로|로)(?=\\s|$)`, 'i'),
  // Doing less or not at all.
  /줄이|줄여|늘리|늘려|끊|참기|금지|금연|금주|제한|자제|피하|않|말기|(?:^|\s)[안덜못]\s/,
  // Longer or uneven rhythms that a rule cannot say.
  /매월|매달|달마다|매년|해마다|분기|격주|격일|격월|이틀|사흘|나흘|열흘|보름|매시간|(?:^|\s)월\s?\d+\s?[회번]/,
  new RegExp(`${NUM}\\s?(?:달|개월)`),
  new RegExp(`${NUM}\\s?(?:일|주|주일|시간|분)\\s?(?:에|마다)(?=\\s|$)`),
  new RegExp(`(?:[02-9]|\\d{2,}|두|세|네)\\s?주(?:일)?(?=\\s|$|차)`),
  // A limited stretch or one particular week or date.
  new RegExp(`${NUM}\\s?(?:일|주|주일|년)\\s?(?:동안|간|연속|내내|채우|챌린지)`),
  /챌린지|이번\s?달|(?:이번|다음|지난|첫|마지막)\s?주|[첫둘셋넷]째|\d월|요일(?:까지|부터)/,
  new RegExp(`[${DAYS}](?:요일)?\\s?[~–-]\\s?[${DAYS}]`),
  // An open number: "주 2~3회", "두세 번".
  new RegExp(`${NUM}\\s?[~–,-]\\s?${NUM}\\s?[회번일]`),
  /한두|두세|두어|서너|너댓|대여섯|몇\s?[번회일]|여러\s?번/,
  // Things that end: events, purchases, decisions.
  /대회|참가|출전|여행|완주|휴가|연차|이직|입사|취업|합격|달성|성공|완성|다녀오|결혼식|걸리는/,
  /(?:정하|고르|세우|짜|찾|알아보|구하|따|끝내|마치|바꾸|옮기|맞추|시작하)기$/,
  /(?:^|\s)사기$|(?:등록|예약|신청|가입|구매|구입|결제|설치)(?:하기)?$/,
  /(?<!습관\s?)만들기$/,
];

/** Usually written down to have less of it: "맥주 주 1회" is a limit. */
const VICES =
  /커피|카페인|(?:^|\s)술(?=\s|$|[을은])|음주|맥주|소주|와인|담배|야식|배달|외식|간식|군것질|디저트|치킨|라면|탄산|콜라|과자|밀가루|게임|유튜브|SNS|인스타|넷플릭스|휴대폰|핸드폰|스마트폰|쇼핑|택시|낮잠/i;
const VICE_AS_WORK = /올리|업로드|촬영|편집|개발|공부|강의|운영/;

/** "매일 쓰는 물건 정리하기": the thing is used daily, not tidied daily. */
const DESCRIBES_A_THING = /매일\s(?:\S+\s)?\S*(?:(?<!에)는|던|먹을|입을|읽을|쓸|할(?!\s일))\s/;

const DAY_LIST = `[${DAYS}](?:요일)?(?:(?:\\s?[·/,]\\s?|\\s|[과와]\\s)?[${DAYS}](?:요일)?)*`;
const END = '(?=\\s|$|마다|에\\s|에는\\s|엔\\s|은\\s)';
const TIME = '(?:아침|점심|저녁|밤|새벽|오전|오후)';

const PER_WEEK = new RegExp(
  `(?:^|\\s)(?:매\\s?)?주(?:에|당|간)?\\s?(?:` +
    `(\\d+)\\s?[회번일]|(${NATIVE.join('|')})\\s?[번회]|([${SINO.join('')}])\\s?[회일]|(하루))` +
    `(?![제차째정간])`,
);
/** "2회", "한 번" on its own. */
const COUNT = new RegExp(
  `(?:^|\\s)(?:(\\d+)\\s?[회번]|(${NATIVE.join('|')})\\s?[번회]|([${SINO.join('')}])\\s?회)(?=\\s|$|씩)`,
);

/** The number in a match of `PER_WEEK` or `COUNT`; "하루" is one. */
function timesOf([, digits, native, sino]: RegExpExecArray): number {
  if (digits) return Number(digits);
  if (native) return NATIVE.indexOf(native) + 1;
  return sino ? SINO.indexOf(sino) + 1 : 1;
}

function weekly(times: number, most: number): RepeatRuleInput | null {
  return times >= 1 && times <= most ? { kind: 'weekly_count', times_per_week: times } : null;
}

const EVERY_WEEK = /(?:^|\s)(?:매\s?주(?=\s|$|마다)|주마다)/;
const EVERY_DAY = new RegExp(
  `(?:^|\\s)(?:매일(?=\\s|$|매일|같이|${TIME})|날마다|${TIME}마다|매\\s?끼(?=\\s|$|니|마다)|끼니마다)`,
);
const PER_DAY = new RegExp(
  `(?:^|\\s)(?:하루(?:에)?|1일)\\s?(?:(?:물|책|영어|단어|운동|명상|스트레칭)\\s)?` +
    `(?:${NUM}\\s?${PER_DAY_UNIT}|만\\s?보|하나(?=\\s|씩|$))`,
  'i',
);

/**
 * The title without the words that say `rule`, for screens that show the
 * repeat under the name: "물 한 잔 매일" is "물 한 잔". Keeps "주말", which says
 * more than once a week, and never returns an empty name.
 */
export function titleWithoutRepeat(title: string, rule: RepeatRuleInput): string {
  if (/주말/.test(title)) return title;
  const text = title.replace(/(^|\s)(?:일주일|1주일|한\s?주|1주)(?:에|당)?(?=\s|$)/g, '$1주');
  const words = {
    daily: /(?:^|\s)(?:매일|날마다)(?=\s|$)/,
    weekly_count: new RegExp(`(?:${PER_WEEK.source}|(?:^|\\s)매\\s?주)(?:씩)?(?=\\s|$)`),
    weekdays: new RegExp(
      `(?:^|\\s)(?:매\\s?주\\s?)?(?:평일|주중|${DAY_LIST})(?:마다|에)?(?=\\s|$)`,
    ),
  }[rule.kind];
  if (!words.test(text)) return title;
  const name = text
    .replace(words, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,]+|[\s,]+$/g, '');
  return name || title;
}

interface DaySet {
  days: number[];
  weekend: boolean;
  /** The title around it. */
  before: string;
  rest: string;
}

/** Chosen weekdays, when the title says that they repeat. */
function daySet(title: string): DaySet | null | 'unclear' {
  const named =
    /(?:^|\s)(?:매\s?주\s?)?(?:매\s?)?(평일|주중|주말)(?=\s|$|마다|에\s|에는\s|엔\s)/.exec(title);
  if (named) {
    const weekend = named[1] === '주말';
    const rest = title.slice(named.index + named[0].length);
    const before = title.slice(0, named.index);
    return { days: weekend ? [6, 7] : [1, 2, 3, 4, 5], weekend, before, rest };
  }
  const listed = new RegExp(
    `(?:^|\\s)(매\\s?주\\s?)?(${DAY_LIST})(?:\\s?${TIME})?(마다)?${END}`,
  ).exec(title);
  if (!listed) return null;
  const [all, everyWeek, list = '', every] = listed;
  const names = list.replaceAll('요일', '');
  const days = [...new Set([...names].map((name) => DAYS.indexOf(name) + 1))]
    .filter((day) => day > 0)
    .sort((a, b) => a - b);
  // "매주 일 정리하기", "매주 월 10만 원": one letter alone may be a word.
  if (list.length === 1) return everyWeek || every ? 'unclear' : null;
  // Without 매주 or 마다 only an obvious list: 월수금, 월·수, 월요일 수요일.
  // "화목" (harmony), "수금" (collecting money) are words too.
  const obvious = days.length >= 3 || (days.length === 2 && /[·/,]|요일/.test(list));
  if (!everyWeek && !every && !obvious) return null;
  return {
    days,
    weekend: false,
    before: title.slice(0, listed.index),
    rest: title.slice(listed.index + all.length),
  };
}

/**
 * The repeat a goal title states, or null when it states none or is unclear.
 * Pure; used when a plan is created from a draft and to suggest a repeat for
 * a goal typed by hand.
 */
export function repeatFromTitle(title: string): RepeatRuleInput | null {
  let text = title.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (/(?:일주일|1주일|한\s?주)\s?(?:동안|간|내내)/.test(text)) return null;
  // One way to say "a week", so that the rhythms below cannot mistake it.
  text = text.replace(/(^|\s)(?:일주일|1주일|한\s?주|1주)(?:에|당)?(?=\s|$)/g, '$1주');
  if (REFUSED.some((pattern) => pattern.test(text))) return null;
  if (VICES.test(text) && !VICE_AS_WORK.test(text)) return null;
  if (DESCRIBES_A_THING.test(text) && !/습관/.test(text)) return null;

  const set = daySet(text);
  const week = PER_WEEK.exec(text);
  if (set === 'unclear') return null;
  // "금요일 저녁마다" is every Friday, not every evening.
  const others = set ? `${set.before} ${set.rest}` : text;
  const everyDay = EVERY_DAY.test(others);
  const perDay = PER_DAY.test(others);

  if (set) {
    const count = COUNT.exec(others);
    // "평일 주 3회": which days is open.
    if (!set.weekend && (week || count)) return null;
    // "평일 매일 30분" is every weekday; "매일 영어, 주말 등산" is two things.
    if (everyDay || perDay) {
      const next = set.rest.replace(/^(?:마다|에는|에|엔|은)?/, '');
      const start = [EVERY_DAY, PER_DAY].some((pattern) => pattern.exec(next)?.index === 0);
      if (!start) return null;
    }
    if (!set.weekend) return { kind: 'weekdays', weekdays: set.days };
    const said = week ?? count;
    // "주말 스쿼트 30회" counts something else than days.
    return weekly(said ? timesOf(said) : 1, 2);
  }
  if (week) {
    // "주 3회 하루 30분" says how long; "매일 5분, 주 3회 30분" is two things.
    if (everyDay) return null;
    return weekly(timesOf(week), 7);
  }
  if (EVERY_WEEK.test(text)) {
    if (everyDay || perDay || new RegExp(`${NUM}\\s?[회번](?=\\s|$|씩)`).test(text)) return null;
    return weekly(1, 7);
  }
  return everyDay || perDay ? { kind: 'daily' } : null;
}
