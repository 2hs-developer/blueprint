import {
  PLAN_AREA_MAX,
  StartPlanInputSchema,
  type PlanDraft,
  type PlanItem,
} from '@blueprint/shared-types';
import { describe, expect, it } from 'vitest';
import {
  addHandItems,
  checkPlanText,
  checkStarters,
  countPlan,
  dayOf,
  dayOfPlan,
  draftFromLines,
  dueFromStart,
  dueWithin,
  firstPicks,
  itemState,
  linesOver,
  moveDueDates,
  orderTodayItems,
  pickStarters,
  readPlanLine,
  readPlanLines,
  splitPlanText,
  startChoice,
  startInJanuary,
  startPlanInput,
  summarizeStartDay,
  withParticle,
} from '../src/index.js';

const item = (id: string, title: string, rest: Partial<PlanItem> = {}): PlanItem => ({
  id,
  title,
  repeat: null,
  time_of_day: 'any',
  due_date: null,
  ask: false,
  ...rest,
});
const daily = { repeat: { kind: 'daily' } } as const;
const on = (...weekdays: number[]) => ({ repeat: { kind: 'weekdays' as const, weekdays } });
const draft = (areas: Record<string, PlanItem[]>, starters: string[] = []): PlanDraft => ({
  wish: '',
  end_day: null,
  areas: Object.entries(areas).map(([title, items]) => ({ title, items })),
  starters,
});

describe('the day and the start day', () => {
  it('ends the day at 4 a.m.', () => {
    expect(dayOf({ date: '2027-01-01', hour: 3 })).toBe('2026-12-31');
    expect(dayOf({ date: '2027-01-01', hour: 4 })).toBe('2027-01-01');
    expect(dayOf({ date: '2027-01-01', hour: 23 })).toBe('2027-01-01');
  });

  it('starts today, tomorrow, or after sleeping', () => {
    const at = (date: string, hour: number) => startChoice({ date, hour });
    expect(at('2027-03-10', 4)).toEqual({
      word: 'today',
      start_day: '2027-03-10',
      end_day: '2027-12-31',
    });
    expect(at('2027-03-10', 17).word).toBe('today');
    expect(at('2026-12-31', 18)).toEqual({
      word: 'tomorrow',
      start_day: '2027-01-01',
      end_day: '2027-12-31',
    });
    expect(at('2027-01-01', 0)).toEqual({
      word: 'after_sleep',
      start_day: '2027-01-01',
      end_day: '2027-12-31',
    });
    expect(at('2026-10-31', 12).end_day).toBe('2026-12-31');
    expect(at('2026-11-01', 12).end_day).toBe('2027-12-31');
  });

  it('takes an end from the text unless it is already past', () => {
    const clock = { date: '2027-03-10', hour: 12 };
    expect(startChoice(clock, '2027-05-22').end_day).toBe('2027-05-22');
    expect(startChoice(clock, '2027-03-01').end_day).toBe('2027-12-31');
  });

  it('offers 1 January only at the end of the year', () => {
    const clock = { date: '2026-12-20', hour: 12 };
    expect(startInJanuary(startChoice(clock), clock)).toEqual({
      word: 'january',
      start_day: '2027-01-01',
      end_day: '2027-12-31',
    });
    expect(startInJanuary(startChoice(clock, '2026-12-28'), clock)!.end_day).toBe('2027-01-01');
    const spring = { date: '2027-03-10', hour: 12 };
    expect(startInJanuary(startChoice(spring), spring)).toBeNull();
  });

  it('counts a check after midnight for a plan that starts on that date', () => {
    const clock = { date: '2027-01-01', hour: 0 };
    expect(dayOfPlan(clock, '2027-01-01')).toBe('2027-01-01');
    expect(dayOfPlan(clock, '2027-01-02')).toBe('2026-12-31');
    expect(dayOfPlan(clock, '2026-12-01')).toBe('2026-12-31');
    expect(dayOfPlan(clock, null)).toBe('2026-12-31');
  });

  it('names the first day and how much there is', () => {
    // 2027-01-01 is a Friday.
    expect(summarizeStartDay([on(1, 3), on(7)], '2027-01-01')).toEqual({
      first_day: '2027-01-03',
      rest_first: true,
      due_count: 0,
      load: 'fine',
    });
    const many = (n: number) =>
      summarizeStartDay(Array(n).fill({ repeat: null }), '2027-01-01').load;
    expect([5, 6, 19, 20].map(many)).toEqual(['fine', 'many', 'many', 'too_many']);
    expect(summarizeStartDay([], '2027-01-01').rest_first).toBe(false);
  });
});

describe('due dates', () => {
  it('never pass the end of the plan, and come back when the end moves back', () => {
    const wanted = '2027-08-01';
    expect(dueWithin(wanted, '2027-05-22')).toBe('2027-05-22');
    expect(dueWithin(wanted, '2027-12-31')).toBe(wanted);
    expect(dueWithin(null, '2027-12-31')).toBeNull();
  });

  it('before the start mean next year', () => {
    expect(dueFromStart('2027-01-01', '2027-01-01')).toBe('2027-01-01');
    expect(dueFromStart('2026-03-05', '2027-01-01')).toBe('2027-03-05');
    expect(dueFromStart('2028-02-29', '2028-03-01')).toBe('2029-02-28');
  });

  it('move along with the start day', () => {
    const moved = moveDueDates(
      draft({ 몸: [item('1', '검진', { due_date: '2026-12-30' }), item('2', '걷기', daily)] }),
      '2026-12-20',
      '2027-01-01',
    );
    expect(moved.areas[0]!.items.map((i) => i.due_date)).toEqual(['2027-01-11', null]);
  });
});

describe('reading lines', () => {
  it('reads how often and when, and takes those words out of the name', () => {
    const cases: [string, string, PlanItem['repeat'], PlanItem['time_of_day']][] = [
      ['물 한 잔 매일', '물 한 잔', { kind: 'daily' }, 'any'],
      ['산책 20분 주 3번', '산책 20분', { kind: 'weekly_count', times_per_week: 3 }, 'any'],
      ['스트레칭 월수금', '스트레칭', { kind: 'weekdays', weekdays: [1, 3, 5] }, 'any'],
      ['일주일에 두 번 글쓰기', '글쓰기', { kind: 'weekly_count', times_per_week: 2 }, 'any'],
      ['매일 저녁 일기 쓰기', '저녁 일기 쓰기', { kind: 'daily' }, 'evening'],
      ['매일 아침 이불 개기', '아침 이불 개기', { kind: 'daily' }, 'morning'],
      ['주 7회 걷기', '걷기', { kind: 'daily' }, 'any'],
      ['주말 등산', '주말 등산', { kind: 'weekly_count', times_per_week: 1 }, 'any'],
    ];
    for (const [line, title, repeat, time_of_day] of cases) {
      expect(readPlanLine(line), line).toEqual({ title, repeat, time_of_day, ask: false });
    }
  });

  it('asks instead of assuming daily', () => {
    for (const line of ['책 읽기', '아침 7시에 일어나기', '맥주 주 1회']) {
      expect(readPlanLine(line), line).toMatchObject({ title: line, repeat: null, ask: true });
    }
  });

  it('drops list marks and blank lines but not numbers that belong to the text', () => {
    const text = '- 물 마시기\r\n\n1. 걷기\n[x] 독서\n① 저축\n1.5km 달리기\n• \n□ 청소';
    expect(readPlanLines(text).map((i) => i.title)).toEqual([
      '물 마시기',
      '걷기',
      '독서',
      '저축',
      '1.5km 달리기',
      '청소',
    ]);
  });

  it('keeps what was set when the text changes', () => {
    const [first, second] = readPlanLines('책 읽기\n걷기');
    const set = { ...first!, repeat: { kind: 'daily' as const }, ask: false, edited: true };
    const inserted = readPlanLines('새 일\n책 읽기\n걷기', [set, second!]);
    expect(inserted[1]).toEqual(set);
    expect(inserted[2]).toEqual(second);
    expect(new Set(inserted.map((i) => i.id)).size).toBe(3);
    // A corrected line keeps its settings; new words about how often win.
    const corrected = readPlanLines('책 열 쪽 읽기\n걷기', [set, second!])[0]!;
    expect(corrected).toMatchObject({ id: set.id, title: '책 열 쪽 읽기', repeat: daily.repeat });
    const changed = readPlanLines('책 읽기 주 2회\n걷기', [set, second!])[0]!;
    expect(changed.repeat).toEqual({ kind: 'weekly_count', times_per_week: 2 });
  });

  it('gives equal lines ids of their own', () => {
    const twice = readPlanLines('걷기\n걷기');
    expect(new Set(twice.map((i) => i.id)).size).toBe(2);
    expect(readPlanLines('걷기\n걷기', twice)).toEqual(twice);
  });

  it('picks a short list whole and three of a long one, in areas of eight', () => {
    const lines = (n: number) =>
      readPlanLines(Array.from({ length: n }, (_, i) => `할 일 ${i}`).join('\n'));
    expect(firstPicks(lines(5))).toHaveLength(5);
    expect(firstPicks(lines(6))).toHaveLength(3);
    expect(linesOver(lines(66))).toBe(2);
    const plan = draftFromLines(lines(12), (n) => (n === 1 ? '할 일' : `할 일 ${n}`));
    expect(countPlan(plan)).toEqual({
      areas: [
        { title: '할 일', count: 8 },
        { title: '할 일 2', count: 4 },
      ],
      total: 12,
    });
  });

  it('adds hand items to a plan, replaces them, and says when they do not fit', () => {
    const plan = draft({ 몸: [item('a', '걷기')] });
    const name = () => '직접 적은 일';
    const once = addHandItems(plan, readPlanLines('책 읽기\n저축'), name)!;
    expect(countPlan(once).areas).toEqual([
      { title: '몸', count: 1 },
      { title: '직접 적은 일', count: 2 },
    ]);
    expect(countPlan(addHandItems(once, readPlanLines('청소'), name)!).total).toBe(2);
    expect(addHandItems(once, [], name)).toEqual(plan);
    const full = draft(
      Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`영역${i}`, [item(`a${i}`, '일')]])),
    );
    expect(addHandItems(full, readPlanLines('청소'), name)).toBeNull();
    // Below the board there is room for all one can write by hand: 64 lines.
    const lines = readPlanLines(Array.from({ length: 65 }, (_, i) => `할 일 ${i}`).join('\n'));
    expect(countPlan(addHandItems(full, lines.slice(0, 64), name, PLAN_AREA_MAX)!)).toMatchObject({
      total: 72,
    });
    expect(addHandItems(full, lines, name, PLAN_AREA_MAX)).toBeNull();
  });

  it('splits a long text into lines without losing words', () => {
    expect(splitPlanText('살 빼기, 돈 모으기. 10,000보 걷기, 1.5km 뛰기')).toEqual([
      '살 빼기',
      '돈 모으기',
      '10,000보 걷기',
      '1.5km 뛰기',
    ]);
    expect(splitPlanText('살 빼기, 돈\n돈 모으기\n돈 모으기')).toEqual([
      '살 빼기, 돈',
      '돈 모으기',
    ]);
  });
});

describe('checking the text before the AI', () => {
  it.each([
    ['내년엔 몸 좀 챙기고 싶어', 'ok'],
    ['살 빼기', 'ok'],
    ['  ', 'empty'],
    ['운동', 'too_short'],
    ['ㅋㅋㅋㅋㅋ', 'unclear'],
    ['가'.repeat(200), 'ok'],
    ['가'.repeat(201), 'too_long'],
    ['다 사라지고 싶어', 'care'],
  ])('%s', (text, result) => expect(checkPlanText(text)).toBe(result));
});

describe('starters', () => {
  // 2027-01-05 is a Tuesday.
  const START = '2027-01-05';
  const plan = draft({
    운동: [
      item('m1', '30분 달리기', daily),
      item('m2', '근력 운동', on(1, 3, 5)),
      item('m3', '스트레칭 5분', daily),
    ],
    여행: [item('t1', '숙소 예약하기'), item('t2', '여행지 세 곳 적기')],
    돈: [item('d1', '적금 가입하기'), item('d2', '쓴 돈 적기', on(1))],
  });

  it('follows all four rules', () => {
    const picks = pickStarters(plan, START, '운동하고 여행 가고 싶어');
    expect(checkStarters(plan, picks, START)).toEqual([]);
    expect(picks).toContain('m3');
  });

  it('keeps a good suggestion and replaces a bad one', () => {
    const good = { ...plan, starters: ['m3', 't2', 'd1'] };
    expect(pickStarters(good, START)).toEqual(['m3', 't2', 'd1']);
    const bad = { ...plan, starters: ['m1', 't1', 'd1'] };
    expect(checkStarters(bad, bad.starters, START)).toEqual(['no_quick_daily', 'too_many_costly']);
    expect(checkStarters(bad, pickStarters(bad, START), START)).toEqual([]);
  });

  it('names what is wrong', () => {
    expect(checkStarters(plan, ['m3', 'm2'], START)).toEqual([
      'wrong_count',
      'too_few_on_start_day',
      'same_area',
    ]);
  });

  it('prefers what the person named', () => {
    const three = draft({
      집: [item('a', '물 마시기', daily)],
      책: [item('b', '책상 닦기')],
      일: [item('c', '메일 정리')],
      여행: [item('d', '갈 곳 적기')],
    });
    expect(pickStarters(three, START, '여행도 가고 싶어')).toContain('d');
  });

  it('does its best when no choice keeps the rules, and is quick with 64 items', () => {
    const none = draft({ 하나: ['a', 'b', 'c', 'd'].map((id) => item(id, `일 ${id}`)) });
    expect(pickStarters(none, START)).toEqual(['a', 'b', 'c']);
    expect(pickStarters(draft({ 하나: [item('a', '일')] }), START)).toEqual(['a']);
    const full = draft(
      Object.fromEntries(
        Array.from({ length: 8 }, (_, a) => [
          `영역 ${a}`,
          Array.from({ length: 8 }, (_, i) => item(`${a}-${i}`, `할 일 ${a}${i}`, daily)),
        ]),
      ),
    );
    const began = performance.now();
    expect(pickStarters(full, START)).toEqual(['0-0', '1-0', '2-0']);
    expect(performance.now() - began).toBeLessThan(2000);
  });
});

describe('particles', () => {
  it.each([
    ['물', '을/를', '물을'],
    ['산책', '이/가', '산책이'],
    ['여행 가기', '이에요/예요', '여행 가기예요'],
    ['카카오', '으로/로', '카카오로'],
    ['서울', '으로/로', '서울로'],
    ['집', '으로/로', '집으로'],
    ['Google', '으로/로', 'Google로'],
    ['Google', '이/가', 'Google이'],
    ['Apple', '으로/로', 'Apple로'],
    ['8시 30', '이/가', '8시 30이'],
    ['목표 2', '이/가', '목표 2가'],
    ['‘운동’', '을/를', '‘운동’을'],
  ] as const)('%s %s', (word, pair, result) => expect(withParticle(word, pair)).toBe(result));
});

describe('starting', () => {
  it('builds a valid start_plan input', () => {
    const input = startPlanInput({
      draft: draft({
        몸: [
          item('1', '걷기', { ...daily, due_date: '2027-03-01', time_of_day: 'evening' }),
          item('2', '검진', { due_date: '2028-01-01', ask: true }),
        ],
      }),
      picks: ['1'],
      title: '2027년',
      line: '건강하게',
      view_type: 'mandalart',
      start_day: '2027-01-01',
      end_day: '2027-12-31',
    });
    expect(StartPlanInputSchema.parse(input)).toEqual(input);
    expect(input.areas[0]!.by_hand).toBe(false);
    expect(input.areas[0]!.items).toEqual([
      { title: '걷기', repeat: daily.repeat, time_of_day: 'evening', due_date: null, doing: true },
      {
        title: '검진',
        repeat: null,
        time_of_day: 'any',
        due_date: '2027-12-31',
        doing: false,
      },
    ]);
  });

  it('knows doing, later and done', () => {
    expect(itemState({ status: 'in_progress', stage: 'doing' })).toBe('doing');
    expect(itemState({ status: 'in_progress', stage: 'later' })).toBe('later');
    expect(itemState({ status: 'done', stage: 'later' })).toBe('done');
    expect(itemState({ status: 'todo' })).toBeNull();
  });

  it('orders today and groups a long list', () => {
    const list = [
      item('eve', '일기', { ...daily, time_of_day: 'evening' }),
      item('any', '전화'),
      item('daily', '물', daily),
      item('soon', '여권', { due_date: '2027-01-03' }),
      item('far', '검진', { due_date: '2027-01-04', time_of_day: 'morning' }),
    ];
    const { grouped, groups } = orderTodayItems(list, '2027-01-01');
    expect(grouped).toBe(false);
    expect(groups.map((g) => [g.group, g.items.map((i) => i.id)])).toEqual([
      ['due_soon', ['soon']],
      ['morning', ['far']],
      ['any', ['daily', 'any']],
      ['evening', ['eve']],
    ]);
    expect(orderTodayItems([...list, ...list], '2027-01-01').grouped).toBe(true);
  });
});
