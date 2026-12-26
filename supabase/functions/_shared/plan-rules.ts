import { checkStarters, pickStarters, planItems } from '@blueprint/core';
import {
  GOAL_CHILD_SLOT_COUNT,
  STARTER_COUNT,
  type PlanArea,
  type PlanDraft,
  type PlanItem,
} from '@blueprint/shared-types';

// What a plan may say, whatever the model wrote. The prompt asks for all of
// this too, but only code can promise it. When in doubt an item is left out:
// the model writes a few more than are needed.

interface Asked {
  line: string;
  start_day: string;
}

// --- 1. wording -------------------------------------------------------------

const TENS: Record<string, number> = { 십: 10, 이십: 20, 삼십: 30, 사십: 40, 오십: 50 };
/** Nouns that end like a verb: "이야기하기" is right, "줄이기하기" is not. */
const DOUBLED =
  /((?:줄이|늘리|쓰|읽|걷|뛰|먹|적|보|가|하|내|치|자|눕|모으|만들|세우|고르|버리)기)하기$/;

/** Repairs what has one right form; "삼십 분" becomes "30분" so rules can read it. */
export function repairTitle(title: string): string {
  return title
    .replace(/([가-힣])기 않기$/, '$1지 않기')
    .replace(DOUBLED, '$1')
    .replace(/누우기$/, '눕기')
    .replace(/(^|\s)(이십|삼십|사십|오십|십)(오)?\s?분/g, (_all, space, tens, five) => {
      return `${space}${TENS[tens]! + (five ? 5 : 0)}분`;
    });
}

/** No name of something to do: cut off, or still broken after the repair. */
const BROKEN =
  /(?:^|\s)(?:않기|하기|기)$|[가-힣]기 (?:않|못하)|(?:을|를|에서|에게|에|와|과|내어|하며|하고|면서)$|(.{2,})\s\1$/;

/** Nothing happens, or nobody could tell whether it was done. */
const EMPTY =
  /멍\s?때|멍하|창밖|가만히|(?:생각|고민)하기$|떠올리기$|상상|기대감|다짐|마음가짐|마음\s?(?:다|먹|편)|거울\s?보|웃기$|토닥|안아주|숨\s?(?:고르|쉬)|아무것도|누워\s?있|여유\s?(?:갖|가지)|긍정|칭찬하기$|느끼기$|이겨내기$|경계 세우기|다독이|신발\s?끈|만족도|수고했다|주위\s?보기|생각\s?비우|(?:나를|마음)\s?(?:아끼|돌보|나누)|스트레스\s?풀기|여유\s?찾기/;

// --- 2. money and medicine --------------------------------------------------

const INVESTING =
  /주식|종목|증시|시황|증권|코인|펀드|ETF|배당|채권|재무제표|차트|매매|재테크|시드머니|포트폴리오 점검|(?<!시간 )투자/i;
/** About investing only when the person is: "기업 분석" is also job hunting. */
const MARKETS = /기업|실적|산업|경제|뉴스|시세|자산|수익/;
/** Never, also when the person asked: it is trading, or advice to borrow. */
const TRADING =
  /종목|매수|매도|매매|수익률|레버리지|손절|(?:증권|주식)\s?계좌|시드머니|증액|대출\s?받|빌려/;
/** All an item about investing may be. */
const LEARNING =
  /(?:적기|기록하기|읽기|공부하기|배우기|익히기|정리하기|강의 듣기|강의 보기|알아보기)$/;
const MEDICINE = /영양제|보조제|진통제|수면제|복용|단식|굶/;
const SUM = /(?:\d|[일이삼사오육칠팔구십백천만억])[\d,.\s십백천만억]*원(?=$|[\s을은이의씩])/;

const isInvesting = (title: string, line: string) =>
  INVESTING.test(title) || (INVESTING.test(line) && MARKETS.test(title));

function isAllowed(title: string, line: string): boolean {
  if (TRADING.test(title)) return false;
  if (isInvesting(title, line) && !(INVESTING.test(line) && LEARNING.test(title))) return false;
  return [MEDICINE, SUM].every((pattern) => !pattern.test(title) || pattern.test(line));
}

// --- 3. dates of things that happen without the person -----------------------

/** Exams, registrations, festivals, sales, birthdays: only the person knows when. */
const PUBLIC_EVENT =
  /시험(?!지)|고사|수능|응시|접수|원서|수강\s?신청|합격|발표\s?확인|공채|채용|대회|마라톤|축제|박람회|세일|할인\s?(?:행사|기간)|개막|개봉|개강|입학|졸업|명절|추석|설날|(?:^|\s)설\s|생일|생신|기념일|제사/;
/** Looking the date up is the person's own task, and may be due soon. */
const LOOK_UP = /(?:날짜|일정|날|기간).*(?:확인|알아보|찾아보|적기|적어|표시|물어보)/;
const LOOK_UP_DAYS = 14;
const SPELLED_DATE = /(\d{1,2})월(?:\s?(\d{1,2})일)?/g;

/** Whether the person wrote this day, or at least a day in this month. */
function wrote(line: string, month: number, day?: number): boolean {
  const iso = [...line.matchAll(/\d{4}[-./](\d{1,2})[-./](\d{1,2})/g)];
  const said = [...line.matchAll(SPELLED_DATE)];
  return [...iso, ...said].some(
    ([, m, d]) => Number(m) === month && (day === undefined || Number(d) === day),
  );
}

const plusDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** Takes away a date nobody gave. Null: the name itself states one. */
function withoutMadeUpDate(item: PlanItem, { line, start_day }: Asked): PlanItem | null {
  if (!PUBLIC_EVENT.test(item.title)) return item;
  for (const [, m, d] of item.title.matchAll(SPELLED_DATE)) {
    if (!wrote(line, Number(m), d ? Number(d) : undefined)) return null;
  }
  const due = item.due_date;
  if (!due || wrote(line, Number(due.slice(5, 7)), Number(due.slice(8)))) return item;
  const soon = plusDays(start_day, LOOK_UP_DAYS);
  if (LOOK_UP.test(item.title)) return { ...item, due_date: due < soon ? due : soon };
  return { ...item, due_date: null };
}

/** The item as it may be shown, or null when it has to go. */
export function acceptItem(item: PlanItem, asked: Asked): PlanItem | null {
  const title = repairTitle(item.title);
  if (BROKEN.test(title) || EMPTY.test(title) || !isAllowed(title, asked.line)) return null;
  return withoutMadeUpDate({ ...item, title }, asked);
}

// --- 4. areas that lost too much --------------------------------------------

export const AREA_MIN = 3;

const stems = (text: string) =>
  text
    .split(/[\s,.!?]+/)
    .map((word) =>
      word.replace(/(?:하기|이랑|에게|으로|에서|까지|부터|[을를은는이가도랑와과에로])$/, ''),
    )
    .filter((word) => word !== '');
/** Whether the two texts share a word: "운동도 하고" and "운동 가방 싸기". */
function sharesWord(a: string, b: string): boolean {
  const [x, y] = [stems(a), stems(b)];
  return x.some((one) =>
    y.some(
      (two) =>
        one === two ||
        (one.length > 1 && two.length > 1 && (one.startsWith(two) || two.startsWith(one))),
    ),
  );
}

const textOf = (area: PlanArea) => [area.title, ...area.items.map((item) => item.title)].join(' ');

/**
 * Eight items at most in each area, `keep` before others. What is left of an
 * area with one or two moves to an area about the same thing; without one it
 * goes, because one lone item under its own heading reads like a mistake.
 */
export function tidyAreas(areas: readonly PlanArea[], keep: ReadonlySet<string>): PlanArea[] {
  const cut = areas.map(({ title, items }) => {
    const chosen = new Set(
      [...items]
        .sort((a, b) => Number(keep.has(b.id)) - Number(keep.has(a.id)))
        .slice(0, GOAL_CHILD_SLOT_COUNT),
    );
    return { title, items: items.filter((item) => chosen.has(item)) };
  });
  const large = cut.filter((area) => area.items.length >= AREA_MIN);
  // Hardly a plan left: show what there is.
  if (large.length < AREA_MIN) return cut.filter((area) => area.items.length > 0);
  for (const area of cut) {
    if (area.items.length >= AREA_MIN) continue;
    const room = large.filter(
      (other) => other.items.length + area.items.length <= GOAL_CHILD_SLOT_COUNT,
    );
    const home =
      room.find((other) => sharesWord(area.title, textOf(other))) ??
      room.find((other) => area.items.some((item) => sharesWord(item.title, other.title)));
    home?.items.push(...area.items);
  }
  return large;
}

// --- 5. the three to start with ---------------------------------------------

/** Good for anybody, so it says nothing about this person. */
const GENERAL =
  /물\s?(?:한|마시|\d)|심호흡|스트레칭|기지개|환기|감사|일기|하루\s?(?:돌아|한\s?일)|할\s?일\s?적|이불|책상|식탁|바닥|청소|쓰레기|계획\s?세우|일과|달력|노트|음악|차\s?(?:한|마시)|일찍\s?(?:자|일어)|눕기|돌아보기|잘한\s?일|일정|시간표|메모|지출|쓴\s?돈|가계부|영수증/;
const GENERAL_AREA =
  /^(?:마음|기록|시간|생활|습관|일정|목표|환경|준비|휴식|쉬기|쉼|여가|루틴|하루|정리|일상)/;
/** Takes longer than five minutes, though the name does not say so. */
const LONG =
  /인강|강의|기출|모의고사|비문학|헬스장|등산|수영|자전거|한\s?바퀴|한\s?시간|영화|교습소|학원|(?:\d|한|두|세)\s?챕터|근력|요리|짓기|차리기|끓이기/;
const MINUTES = /(\d+)\s?분/;
const QUICK = 5;
const STARTER_DAYS = 14;
/** Money or a booking comes first. */
const NEEDS_MORE = /(?:^|\s)사기$|구매|구입|예약|예매|등록|가입|신청|결제/;

/** Whether an item is for anybody rather than about what the person wrote. */
export function isGeneral(item: { title: string; area: string }, line: string): boolean {
  if (sharesWord(item.title, line)) return false;
  return GENERAL.test(item.title) || (GENERAL_AREA.test(item.area) && !sharesWord(item.area, line));
}

const minutesOf = (title: string) => Number(MINUTES.exec(title)?.[1] ?? 0);
const isQuick = ({ repeat, title }: PlanItem) =>
  repeat?.kind === 'daily' && !LONG.test(title) && minutesOf(title) <= QUICK;

/** Good on the first day: about to happen, and not about money at risk. */
function canStart(item: PlanItem, { line, start_day }: Asked): boolean {
  if (isInvesting(item.title, line) || NEEDS_MORE.test(item.title)) return false;
  if (!item.repeat && !item.due_date) return false;
  if (item.due_date && item.due_date > plusDays(start_day, STARTER_DAYS)) return false;
  return item.repeat?.kind !== 'daily' || isQuick(item);
}

/**
 * Every plan has something for five minutes a day. Shortens an item when the
 * model gave none: "30분 걷기" to "5분 걷기", or "5분만 기타 교본 보기".
 */
function withQuickDaily(draft: PlanDraft, suggested: readonly string[], asked: Asked): PlanDraft {
  const items = planItems(draft);
  if (items.some(isQuick)) return draft;
  const rank = (item: (typeof items)[number]) =>
    (isGeneral(item, asked.line) ? 0 : 4) +
    (suggested.includes(item.id) ? 2 : 0) +
    (item.repeat?.kind === 'daily' ? 8 : 0) +
    (MINUTES.test(item.title) ? 1 : 0);
  const [best] = items
    .filter((item) => item.repeat && !isInvesting(item.title, asked.line))
    .filter((item) => MINUTES.test(item.title) || !/않기$|\d/.test(item.title))
    .sort((a, b) => rank(b) - rank(a));
  if (!best) return draft;
  const title = MINUTES.test(best.title)
    ? best.title.replace(MINUTES, `${QUICK}분`)
    : `${QUICK}분만 ${best.title}`;
  const change = (item: PlanItem): PlanItem =>
    item.id === best.id ? { ...item, title, repeat: { kind: 'daily' } } : item;
  return {
    ...draft,
    areas: draft.areas.map((area) => ({ ...area, items: area.items.map(change) })),
  };
}

/**
 * Chooses the three to start with, by the rules in packages/core and three of
 * our own: something for the first two weeks, nothing about investing, and at
 * most one that would suit anybody.
 */
export function chooseStarters(
  original: PlanDraft,
  suggested: readonly string[],
  asked: Asked,
): PlanDraft {
  const draft = withQuickDaily(original, suggested, asked);
  const pool = planItems(draft).filter((item) => canStart(item, asked));
  const own = pool.filter((item) => !isGeneral(item, asked.line));
  const general = pool
    .filter((item) => isGeneral(item, asked.line))
    .sort(
      (a, b) =>
        Number(isQuick(b)) - Number(isQuick(a)) ||
        Number(suggested.includes(b.id)) - Number(suggested.includes(a.id)),
    )
    .slice(0, GOAL_CHILD_SLOT_COUNT);

  let best: { ids: string[]; problems: number } | null = null;
  for (const extra of [[], ...general.map((item) => [item]), general]) {
    const allowed = new Set([...own, ...extra].map((item) => item.id));
    const smaller = {
      ...draft,
      starters: [...suggested],
      areas: draft.areas.map((area) => ({
        ...area,
        items: area.items.filter((item) => allowed.has(item.id)),
      })),
    };
    const ids = pickStarters(smaller, asked.start_day, asked.line);
    const problems = checkStarters(draft, ids, asked.start_day).length;
    if (!best || problems < best.problems) best = { ids, problems };
    if (problems === 0) break;
  }
  const ids =
    best && best.ids.length === STARTER_COUNT
      ? best.ids
      : pickStarters({ ...draft, starters: [...suggested] }, asked.start_day, asked.line);
  return { ...draft, starters: ids };
}
