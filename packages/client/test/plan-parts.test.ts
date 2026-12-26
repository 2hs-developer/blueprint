import { readFileSync } from 'node:fs';
import type { GoalNode, GoalRepeatRule, HabitCheck, ProgressLog } from '@blueprint/shared-types';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_FORM,
  LEGAL,
  LEGAL_TO_CHECK,
  START_COPY,
  TERMS_VERSION,
  allAreas,
  buildHomeModel,
  canRemindOnFirstDay,
  changesOf,
  dateOf,
  entriesOf,
  entryLines,
  firstDueDate,
  formFromTitle,
  formOf,
  goalRuleText,
  goalSide,
  itemOf,
  layoutOf,
  legalNotices,
  pickedDue,
  planProgressOf,
  repeatFrom,
  repeatOf,
  restOf,
  ruleInput,
  startWordOf,
  talkOf,
  timesOf,
  titleErrorOf,
  weekOf,
  withWeekday,
  type HomeModel,
  type PlanRead,
  type TodayClock,
  type TodayEntry,
} from '../src/index.js';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const BOARD = uuid(1);
const c = START_COPY.today;
/** Wednesday, 6 January 2027, noon in Korea. */
const CLOCK: TodayClock = {
  now: '2027-01-06T03:00:00.000Z',
  today: '2027-01-06',
  utcOffsetMinutes: 540,
  dayOffsetMinutes: 300,
};
const at = (day: string): TodayClock => ({ ...CLOCK, today: day, now: `${day}T03:00:00.000Z` });

type Rule = Partial<GoalRepeatRule> & { kind: GoalRepeatRule['kind'] };
interface Item extends Partial<GoalNode> {
  rule?: Rule;
  checks?: string[];
}

/** A plan with one area; `start` null: from before, nobody chose on it. */
function plan(
  items: Item[],
  { start = '2027-01-04' as string | null, clock = CLOCK, logs = [] as ProgressLog[] } = {},
): PlanRead {
  const node = (n: number, level: GoalNode['level'], parent: number | null, extra: object = {}) =>
    ({
      id: uuid(n),
      user_id: uuid(900),
      board_id: BOARD,
      parent_goal_id: parent === null ? null : uuid(parent),
      level,
      title: `목표 ${n}`,
      memo: null,
      status: 'todo',
      progress_pct: 0,
      target_date: null,
      period: null,
      color: null,
      position_index: n % 20,
      created_at: '2026-12-20T03:00:00+00:00',
      updated_at: '2026-12-20T03:00:00+00:00',
      updated_by: 'user',
      ...extra,
    }) as GoalNode;
  const detail = {
    board: {
      id: BOARD,
      user_id: uuid(900),
      title: '계획',
      year: 2027,
      period_start: start,
      period_end: '2027-12-31',
      theme_color: null,
      is_archived: false,
      created_at: '2026-12-20T03:00:00+00:00',
      updated_at: '2026-12-20T03:00:00+00:00',
    },
    views: [],
    goals: [
      node(10, 'core', null, { title: '몸 챙기기' }),
      node(11, 'sub', 10, { title: '몸' }),
      ...items.map(({ rule: _rule, checks: _checks, ...item }, index) =>
        node(21 + index, 'action', 11, start === null ? item : { stage: 'doing', ...item }),
      ),
    ],
    cells: [],
  } as PlanRead['detail'];
  const habits = {
    rules: items.flatMap(({ rule }, index) =>
      rule
        ? [
            {
              id: uuid(300 + index),
              user_id: uuid(900),
              board_id: BOARD,
              goal_node_id: uuid(21 + index),
              effective_from: start ?? '2027-01-01',
              weekdays: null,
              times_per_week: null,
              created_at: '2026-12-20T03:00:00+00:00',
              ...rule,
            } as GoalRepeatRule,
          ]
        : [],
    ),
    checks: items.flatMap(({ checks = [] }, index) =>
      checks.map(
        (check_date, n) =>
          ({
            id: uuid(4000 + index * 100 + n),
            user_id: uuid(900),
            board_id: BOARD,
            goal_node_id: uuid(21 + index),
            check_date,
            source: 'app',
            created_at: '2027-01-04T03:00:00+00:00',
          }) as HabitCheck,
      ),
    ),
  };
  return { detail, habits, logs, home: buildHomeModel(detail, logs, clock, undefined, habits) };
}
const say = (
  plans: PlanRead[],
  { ticked = [] as string[], clock = CLOCK, platform = 'app' as 'app' | 'web' } = {},
) => {
  const entries = entriesOf(plans);
  return talkOf(plans, entries, ({ pick }) => ticked.includes(pick.goal_id), { clock, platform });
};
const water: Item = { title: '물 한 잔', rule: { kind: 'daily' } };
const run: Item = { title: '달리기', rule: { kind: 'weekdays', weekdays: [5] } };

describe('the sentence over today', () => {
  it('says when a plan begins, and on the web how to come back', () => {
    const night = at('2027-01-03');
    const ahead = plan([water], { clock: night });
    expect(say([ahead], { clock: night })).toEqual([c.before('tomorrow')]);
    expect(say([ahead], { clock: night, platform: 'web' })).toEqual([
      c.before('tomorrow'),
      c.comeBack,
    ]);
    const december = at('2026-12-20');
    const january = plan([water], { start: '2027-01-01', clock: december });
    expect(say([january], { clock: december, platform: 'web' })).toEqual([
      c.before('january'),
      c.comeBack,
    ]);
  });

  it('offers one thing on the first day, praises the first tick, then the whole list', () => {
    const fresh = plan([{ title: '여권' }, water], { start: '2027-01-06' });
    expect(say([fresh])).toEqual([c.justOne('물 한 잔')]);
    expect(say([fresh], { ticked: [uuid(22)] })).toEqual([c.firstDayBegun]);
    expect(say([fresh], { ticked: [uuid(21), uuid(22)] })).toEqual([c.allDone]);
  });

  it('is silent on all other days, and on a plan from before', () => {
    expect(say([plan([{ ...water, checks: ['2027-01-05'] }])])).toEqual([]);
    const old = plan([water], { start: null });
    expect(say([old])).toEqual([]);
    expect(say([old], { ticked: [uuid(21)] })).toEqual([c.allDone]);
  });

  it('greets a new plan next to one from before, but not its ticks', () => {
    const old = plan([water], { start: null });
    const fresh = plan([water, { title: '여권' }], { start: '2027-01-06' });
    const entries = entriesOf([old, fresh]);
    const talk = (done: (entry: TodayEntry) => boolean) =>
      talkOf([old, fresh], entries, done, { clock: CLOCK, platform: 'app' });
    expect(talk(({ plan: of }) => of === old)).toEqual([c.justOne('물 한 잔')]);
    expect(talk(({ plan: of, pick }) => of === fresh && pick.title === '여권')).toEqual([
      c.firstDayBegun,
    ]);
    const clock = at('2027-01-05');
    const ahead = plan([water], { start: '2027-01-06', clock });
    expect(say([plan([water], { start: null, clock }), ahead], { clock })).toEqual([c.newPlanSoon]);
  });

  it('names the next day after a day off', () => {
    expect(say([plan([run])])).toEqual([c.restDay(5, '달리기')]);
  });

  it('tells nothing chosen from all finished', () => {
    const later = { stage: 'later' as const };
    expect(say([plan([later])])).toEqual([c.nothingChosen]);
    const finished = { status: 'done' as const, progress_pct: 100, stage: 'doing' as const };
    expect(say([plan([finished, later])])).toEqual([c.allFinished]);
  });
});

describe('what stands under an item', () => {
  const week = (item: Item, done?: boolean, options = {}) => {
    const of = plan([item], options);
    return weekOf({ plan: of, pick: of.home.picks[0]! }, done)!;
  };
  const states = (item: Item, done?: boolean, options = {}) =>
    week(item, done, options).marks.map(({ state }) => state);

  it('shows the days that are done, due and off, and today as it is on the screen', () => {
    const item: Item = {
      rule: { kind: 'weekdays', weekdays: [1, 3, 5] },
      checks: ['2027-01-04'],
    };
    expect(states(item)).toEqual(['done', 'off', 'today', 'off', 'open', 'off', 'off']);
    expect(states(item, true)[2]).toBe('done');
    expect(week(item, true).name).toBe(c.weekName(2));
  });

  it('counts so many times a week: no more than are left, and also what was too much', () => {
    const three: Rule = { kind: 'weekly_count', times_per_week: 3 };
    expect(states({ rule: three, checks: ['2027-01-04'] })).toEqual(['done', 'open', 'open']);
    // The plan starts on Saturday.
    const clock = at('2027-01-09');
    expect(states({ rule: three }, false, { start: '2027-01-09', clock })).toHaveLength(2);
    const much = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07'];
    const four = plan([{ rule: three, checks: much }], { clock: at('2027-01-08') });
    const pick = { goal_id: uuid(21), done: false } as HomeModel['picks'][number];
    expect(weekOf({ plan: four, pick })!.marks).toHaveLength(4);
  });

  it('shows the week of the first day before the start, and none for one time', () => {
    const clock = at('2027-01-03');
    expect(states(water, false, { clock })).toEqual(Array(7).fill('open'));
    const once = plan([{ title: '여권' }]);
    expect(weekOf({ plan: once, pick: once.home.picks[0]! })).toBeNull();
  });

  it('says how often, and of which plan when there are more', () => {
    const [entry] = entriesOf([plan([water])]);
    expect(entryLines(entry!, false)).toEqual(['매일']);
    expect(entryLines(entry!, true)).toEqual(['매일', '몸 챙기기']);
  });

  it('counts what comes on another day apart from what waits', () => {
    expect(restOf([plan([water, run, { stage: 'later' }])])).toEqual({ otherDays: 1, inPlan: 1 });
    expect(restOf([plan([{ progress_pct: 100 }], { start: null })])).toEqual({
      otherDays: 0,
      inPlan: 0,
    });
  });
});

describe('days', () => {
  it('calls the start by its word, and nothing once it has begun', () => {
    const from = (day: string, starts_on: string | null) => ({ day, starts_on });
    expect(startWordOf(from('2026-12-20', '2026-12-21'), '2026-12-20')).toBe('tomorrow');
    expect(startWordOf(from('2026-12-20', '2027-01-01'), '2026-12-20')).toBe('january');
    expect(startWordOf(from('2026-12-21', null), '2026-12-20')).toBe('after_sleep');
    expect(startWordOf(from('2026-12-21', null), '2026-12-21')).toBeNull();
  });

  it('changes a repeat from the day of the plan', () => {
    const night: TodayClock = { ...CLOCK, now: '2027-01-05T17:00:00.000Z', today: '2027-01-05' };
    expect(repeatFrom({ period_start: '2027-01-01' }, night)).toBe('2027-01-05');
    expect(repeatFrom({ period_start: '2027-01-06' }, night)).toBe('2027-01-06');
    expect(repeatFrom({ period_start: '2027-02-01' }, night)).toBe('2027-02-01');
    expect(repeatFrom({ period_start: null }, night)).toBe('2027-01-05');
  });

  it('asks about a reminder only when the phone can plan it', () => {
    const model = (starts_on: string | null, kind: string) =>
      ({ day: '2026-12-20', starts_on, picks: [{ kind }] }) as unknown as HomeModel;
    expect(canRemindOnFirstDay(model('2026-12-21', 'habit'), 'tomorrow')).toBe(true);
    expect(canRemindOnFirstDay(model('2026-12-21', 'goal'), 'tomorrow')).toBe(false);
    expect(canRemindOnFirstDay(model('2027-01-01', 'habit'), 'january')).toBe(false);
    expect(canRemindOnFirstDay(model(null, 'habit'), null)).toBe(false);
  });

  it('reads a stored rule back as it was given', () => {
    expect(ruleInput(null)).toBeNull();
    expect(ruleInput({ kind: 'weekly_count', weekdays: null, times_per_week: 3 })).toEqual({
      kind: 'weekly_count',
      times_per_week: 3,
    });
  });
});

describe('the plan tab', () => {
  const of = plan([
    { ...water, progress_pct: 3 },
    { title: '여권', progress_pct: 40 },
    { status: 'done', progress_pct: 100 },
    { stage: 'later' },
  ]);
  const [first, , , waits] = of.detail.goals.filter(({ level }) => level === 'action');

  it('lists areas below the board too, and what is done, furthest first', () => {
    const layout = layoutOf(of);
    expect(allAreas(layout).map(({ goal, actions }) => [goal.title, actions.length])).toEqual([
      ['몸', 4],
    ]);
    const { doing, finished, waiting } = planProgressOf(of, layout);
    expect(doing.map(({ goal }) => goal.title)).toEqual(['여권', '물 한 잔']);
    expect(finished).toHaveLength(1);
    expect(waiting).toBe(true);
    expect(layout.areas).toHaveLength(8);
    expect(layout.addArea).toHaveLength(8);
  });

  it('says how far at the side, a rule below, and days or times when they are known', () => {
    expect(goalSide(of, first!)).toEqual({ side: '3%', zero: false });
    expect(goalSide(of, waits!)).toEqual({ side: null, zero: true });
    expect(goalRuleText(of, first!)).toBe('매일');
    expect(timesOf(of, first!)).toBeNull();
    expect(timesOf(of, first!, new Map([[first!.id, 12]]))).toBe('12일');
    expect(timesOf({ ...of, check_counts: new Map([[first!.id, 2]]) }, first!)).toBe('2일');
  });
});

describe('the form of one item', () => {
  const stored = {
    id: 'i1',
    title: '산책',
    repeat: { kind: 'weekly_count' as const, times_per_week: 3 },
    time_of_day: 'evening' as const,
    due_date: null,
    ask: false,
  };

  it('reads and writes the same rule, and seven days as every day', () => {
    expect(itemOf(stored, formOf(stored))).toEqual(stored);
    expect(changesOf(formOf(stored), formOf(stored))).toEqual([]);
    const seven = { ...EMPTY_FORM, often: 'weekdays' as const, weekdays: [1, 2, 3, 4, 5, 6, 7] };
    expect(repeatOf(seven)).toEqual({ kind: 'daily' });
    const times = { ...stored, repeat: { kind: 'weekly_count' as const, times_per_week: 7 } };
    expect(formOf(times).often).toBe('daily');
  });

  it('leaves how often open when the words do not say it, and reads it from a new name', () => {
    const form = formOf({ ...stored, repeat: null, ask: true });
    expect(form.often).toBeNull();
    expect(itemOf(stored, form)).toMatchObject({ ask: true, repeat: null });
    expect(formFromTitle(EMPTY_FORM, '물 한 잔 매일').often).toBe('daily');
  });

  it('keeps the last weekday', () => {
    expect(withWeekday([1], 1)).toBeNull();
    expect(withWeekday([1, 3], 1)).toEqual([3]);
  });

  it('says only what changed, and drops a date from something repeated', () => {
    const once = formOf({ ...stored, repeat: null, due_date: '2027-02-01' });
    expect(changesOf(once, { ...once, often: 'daily' }).map(({ kind }) => kind)).toEqual([
      'repeat',
      'due',
    ]);
  });

  it('allows a long name of the AI, but none longer', () => {
    const long = 'ㄱ'.repeat(50);
    expect(titleErrorOf(long, long)).toBeNull();
    expect(titleErrorOf(`${long}ㄱ`, long)).toBe(START_COPY.edit.nameLong);
    expect(titleErrorOf(' ', long)).toBe(START_COPY.edit.nameEmpty);
  });

  it('keeps a date between the start and the end', () => {
    expect(dateOf(2027, 2, 31)).toBe('2027-02-28');
    expect(pickedDue(1, 8, '2026-12-27', '2027-12-31')).toBe('2027-01-08');
    expect(pickedDue(12, 30, '2027-01-01', '2027-05-22')).toBe('2027-05-22');
    expect(firstDueDate('2027-01-01', '2027-12-31')).toBe('2027-01-31');
    expect(firstDueDate('2027-01-01', '2027-01-10')).toBe('2027-01-10');
  });
});

describe('the legal texts', () => {
  const text = (signUp: 'old' | 'new') =>
    Object.values(legalNotices(signUp))
      .flatMap(({ title, paragraphs }) => [title, ...paragraphs])
      .join('\n');

  it('keeps the old one as it was for the sign-up that asks for a name', () => {
    expect(legalNotices('old')).toBe(LEGAL);
    expect(text('old')).toContain('이름, 이메일 주소');
  });

  it('asks for no name or answers, and names the AI company in the privacy text only', () => {
    const { terms, privacy } = legalNotices('new');
    expect(text('new')).not.toMatch(/프로필|직업/);
    expect(privacy.paragraphs.join()).toMatch(/Google.*미국/);
    expect(terms.paragraphs.join()).not.toMatch(/Google|Gemini/);
    expect(terms.paragraphs.join()).toContain('AI가 적은 글을 읽고');
    expect(privacy.title).toBe(START_COPY.agree.privacy);
    expect(terms.title).toBe(START_COPY.agree.terms);
  });

  it('says for how long an unstarted plan stays, as the database has it', () => {
    const migration = readFileSync(
      new URL('../../../supabase/migrations/20261226001000_plan_starts.sql', import.meta.url),
      'utf8',
    );
    expect(migration).toContain("interval '7 days'");
    expect(text('new')).toContain('7일 동안 그대로 두면');
  });

  it('has a version, and a list for the expert that no text shows', () => {
    expect(TERMS_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const point of LEGAL_TO_CHECK) expect(text('new')).not.toContain(point);
  });
});
