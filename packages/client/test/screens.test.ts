import type { Board, GoalRepeatRule, ProgressLog } from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AppError,
  boardSummary,
  chooseHomeBoard,
  createNewPlanFlow,
  createPlan,
  currentRule,
  draftPlan,
  formatDay,
  formatMoment,
  goalHistory,
  homeHeadline,
  isOnKnob,
  isSliderDrag,
  parseProgressEntry,
  pickMeta,
  planFromInput,
  progressAtRatio,
  progressBeforeDone,
  repeatFormOf,
  repeatLabel,
  repeatNotice,
  ruleFromForm,
  startPlan,
  stepProgress,
  type BoardsApi,
  type BoardSummary,
  type PlanDraft,
} from '../src/index.js';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TEXT = '올해는 건강 챙기면서 이직하기';
const PLAN = { ...planFromInput(TEXT, 2027), sub_goals: [{ title: '건강' }] };

describe('new plan flow', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  function setup() {
    const answers: ((draft: PlanDraft) => void)[] = [];
    const boards: { resolve(id: string): void; reject(cause: unknown): void }[] = [];
    const create = vi.fn(
      (..._args: unknown[]) =>
        new Promise<string>((resolve, reject) => void boards.push({ resolve, reject })),
    );
    const flow = createNewPlanFlow({
      draft: () => new Promise((resolve) => void answers.push(resolve)),
      create,
    });
    const settle = () => vi.advanceTimersByTimeAsync(0);
    return { flow, answers, boards, create, settle };
  }

  it('shows the draft before anything is created', async () => {
    const { flow, answers, boards, create, settle } = setup();
    flow.start(TEXT, 2027);
    expect(flow.getState()).toMatchObject({ step: 'waiting', slow: false });
    answers[0]!({ ok: true, plan: PLAN });
    await settle();
    expect(flow.getState()).toMatchObject({ step: 'preview', plan: PLAN });
    expect(create).not.toHaveBeenCalled();
    flow.accept();
    flow.accept();
    boards[0]!.resolve(uuid(1));
    await settle();
    expect(flow.getState()).toEqual({ step: 'created', boardId: uuid(1), drafted: true });
    flow.accept();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('switches the format of one draft, and creates one board in the chosen one', async () => {
    const { flow, answers, boards, create, settle } = setup();
    flow.start(TEXT, 2027);
    flow.chooseFormat('mindmap');
    expect(flow.getState().step).toBe('waiting');
    answers[0]!({ ok: true, plan: PLAN });
    await settle();
    expect(flow.getState()).toMatchObject({ format: 'mandalart' });
    flow.chooseFormat('task_list');
    flow.chooseFormat('mindmap');
    expect(answers).toHaveLength(1);
    flow.accept();
    // Too late: the board on its way opens as what was on screen.
    flow.chooseFormat('task_list');
    flow.accept();
    expect(flow.getState()).toMatchObject({ format: 'mindmap', creating: true });
    boards[0]!.reject(new Error('Failed to fetch'));
    await settle();
    expect(flow.getState()).toMatchObject({ step: 'preview', format: 'mindmap', creating: false });
    flow.accept();
    boards[1]!.resolve(uuid(1));
    await settle();
    expect(create.mock.calls).toEqual([
      [expect.objectContaining(PLAN), 'mindmap'],
      [create.mock.calls[0]![0], 'mindmap'],
    ]);
  });

  it('offers to skip after five seconds, and a late draft cannot make a second board', async () => {
    const { flow, answers, boards, create, settle } = setup();
    flow.start(TEXT, 2027);
    await vi.advanceTimersByTimeAsync(5000);
    expect(flow.getState()).toMatchObject({ step: 'waiting', slow: true });
    flow.startBlank();
    flow.startBlank();
    // The draft arrives while the empty board is being created.
    answers[0]!({ ok: true, plan: PLAN });
    await settle();
    expect(flow.getState()).toMatchObject({ step: 'waiting', creating: true });
    boards[0]!.resolve(uuid(1));
    await settle();
    expect(flow.getState()).toEqual({ step: 'created', boardId: uuid(1), drafted: false });
    flow.start(TEXT, 2027);
    flow.backToInput();
    expect(flow.getState().step).toBe('created');
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(expect.objectContaining(planFromInput(TEXT, 2027)));
  });

  it('drops the draft of a cancelled request', async () => {
    const { flow, answers, settle } = setup();
    flow.start(TEXT, 2027);
    flow.backToInput();
    flow.start(TEXT, 2027);
    answers[0]!({ ok: true, plan: PLAN });
    await settle();
    expect(flow.getState().step).toBe('waiting');
  });

  it('stays on the failure screen when the board cannot be created, and can retry', async () => {
    const { flow, answers, boards, create, settle } = setup();
    flow.start(TEXT, 2027);
    answers[0]!({ ok: false, reason: 'rate_limited' });
    await settle();
    expect(flow.getState()).toMatchObject({ step: 'failed', reason: 'rate_limited' });
    flow.startBlank();
    boards[0]!.reject(new Error('Failed to fetch'));
    await settle();
    expect(flow.getState()).toMatchObject({
      step: 'failed',
      reason: 'rate_limited',
      createError: '보드를 만들지 못했어요. 다시 시도해 주세요.',
    });
    flow.startBlank();
    boards[1]!.reject(new AppError('too_many_boards'));
    await settle();
    expect(flow.getState()).toMatchObject({ createError: expect.stringContaining('50개') });
    expect(create).toHaveBeenCalledTimes(2);
  });
});

describe('drafting and creating a plan', () => {
  const client = (invoke: () => Promise<unknown>) =>
    ({ functions: { invoke } }) as unknown as SupabaseClient;

  it('gives up waiting after the timeout', async () => {
    const never = client(() => new Promise(() => undefined));
    expect(await draftPlan(never, TEXT, 2027, { timeoutMs: 5 })).toEqual({
      ok: false,
      reason: 'timeout',
    });
  });

  it('uses the short core goal of the draft and keeps what the user wrote', async () => {
    const draft = { core_goal: '건강하게 이직하는 해', sub_goals: [{ title: '건강' }] };
    const result = await draftPlan(
      client(async () => ({ data: { draft }, error: null })),
      TEXT,
      2027,
    );
    expect(result).toEqual({
      ok: true,
      plan: {
        title: '건강하게 이직하는 해',
        year: 2027,
        core_goal: '건강하게 이직하는 해',
        sub_goals: [{ title: '건강' }],
        memo: TEXT,
      },
    });
  });

  it('saves the memo on the core goal', async () => {
    const saveGoal = vi.fn().mockResolvedValue({});
    const createBoard = vi.fn().mockResolvedValue(uuid(1));
    const getBoard = vi.fn().mockResolvedValue({ cells: [{ id: uuid(5), level: 'core' }] });
    const api = { createBoard, getBoard, saveGoal } as unknown as BoardsApi;
    expect(await createPlan(api, { ...PLAN, memo: '메모' })).toBe(uuid(1));
    expect(createBoard.mock.calls[0]![0]).not.toHaveProperty('memo');
    expect(saveGoal).toHaveBeenCalledWith(uuid(1), uuid(5), { memo: '메모' });
  });

  /** Boards as the server keeps them: one per change id. */
  function boardServer() {
    const boards = new Map<string, { id: string; memo: string | null }>();
    const faults: ('lose_reply' | 'memo_fails')[] = [];
    const api = {
      createBoard: async (_input: unknown, options: { changeId?: string } = {}) => {
        const key = options.changeId ?? `none-${boards.size}`;
        const board = boards.get(key) ?? { id: uuid(boards.size + 1), memo: null };
        boards.set(key, board);
        if (faults[0] === 'lose_reply') {
          faults.shift();
          throw new AppError('offline');
        }
        return board.id;
      },
      getBoard: async (id: string) => {
        const board = [...boards.values()].find((item) => item.id === id);
        return board && { cells: [{ id, level: 'core', memo: board.memo }] };
      },
      saveGoal: async (id: string, _cell: string, fields: { memo: string }) => {
        if (faults[0] === 'memo_fails') {
          faults.shift();
          throw new AppError('offline');
        }
        [...boards.values()].find((item) => item.id === id)!.memo = fields.memo;
      },
    } as unknown as BoardsApi;
    return { api, boards, faults };
  }
  const LONG =
    '올해는 건강을 챙기면서 이직도 하고 책도 많이 읽고 가족과 시간도 더 보내고 싶어요. '.repeat(2);
  const settled = (flow: ReturnType<typeof createNewPlanFlow>) =>
    vi.waitFor(() => {
      const state = flow.getState();
      if (state.step === 'waiting' || ('creating' in state && state.creating)) throw new Error();
      return state;
    });

  it('pressing again after a lost reply opens the board already made', async () => {
    for (const result of [
      { ok: true, plan: PLAN },
      { ok: false, reason: 'provider_error' },
    ] satisfies PlanDraft[]) {
      const { api, boards, faults } = boardServer();
      const flow = createNewPlanFlow({
        draft: async () => result,
        create: (plan) => createPlan(api, plan),
      });
      const press = result.ok ? flow.accept : flow.startBlank;
      flow.start(TEXT, 2027);
      await settled(flow);
      faults.push('lose_reply');
      press();
      expect(await settled(flow)).toMatchObject({ createError: expect.any(String) });
      press();
      expect(await settled(flow)).toMatchObject({ step: 'created', boardId: uuid(1) });
      expect(boards.size).toBe(1);
    }
  });

  it('says so when a long text was not saved, and saves it on the next press', async () => {
    const { api, boards, faults } = boardServer();
    const flow = createNewPlanFlow({
      draft: async () => ({ ok: false, reason: 'provider_error' }),
      create: (plan) => createPlan(api, plan),
    });
    flow.start(LONG, 2027);
    await settled(flow);
    faults.push('memo_fails');
    flow.startBlank();
    expect(await settled(flow)).toMatchObject({
      step: 'failed',
      textNotSaved: true,
      createError: '계획은 만들었는데 적은 글을 저장하지 못했어요. 다시 눌러 주세요.',
    });
    flow.startBlank();
    expect(await settled(flow)).toMatchObject({ step: 'created', boardId: uuid(1) });
    expect([...boards.values()]).toEqual([{ id: uuid(1), memo: LONG.trim() }]);
  });

  it('startPlan goes on with the same plan when it is called again', async () => {
    const { api, boards, faults } = boardServer();
    const invoke = vi.fn(async () => ({ data: null, error: { message: 'down' } }));
    const start = (text: string) => startPlan(client(invoke), api, text, 2027);
    faults.push('lose_reply', 'memo_fails');
    await expect(start(LONG)).rejects.toMatchObject({ code: 'offline' });
    await expect(start(LONG)).rejects.toMatchObject({ code: 'plan_text_not_saved' });
    expect(await start(LONG)).toMatchObject({ boardId: uuid(1), drafted: false });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect([...boards.values()]).toEqual([{ id: uuid(1), memo: LONG.trim() }]);
    // Finished: the same words make a new plan the next time.
    expect((await start(LONG)).boardId).toBe(uuid(2));
  });
});

describe('progress slider', () => {
  it('snaps to tens and steps from odd values to the next ten', () => {
    expect([-0.2, 0, 0.04, 0.05, 0.37, 1, 1.4].map(progressAtRatio)).toEqual([
      0, 0, 0, 10, 40, 100, 100,
    ]);
    expect([stepProgress(37, 1), stepProgress(37, -1)]).toEqual([40, 30]);
    expect([stepProgress(40, 1), stepProgress(40, -1)]).toEqual([50, 30]);
    expect([stepProgress(100, 1), stepProgress(0, -1)]).toEqual([100, 0]);
  });

  it('tells a tap from a drag at 8px and the knob from the bar', () => {
    expect([isSliderDrag(7, 0), isSliderDrag(8, 0), isSliderDrag(-6, 6)]).toEqual([
      false,
      true,
      true,
    ]);
    expect([isOnKnob(100, 120), isOnKnob(100, 130)]).toEqual([true, false]);
  });

  it('accepts only whole numbers from 0 to 100', () => {
    for (const [text, value] of [
      ['0', 0],
      [' 37 ', 37],
      ['100', 100],
      ['55%', 55],
    ] as const) {
      expect(parseProgressEntry(text)).toEqual({ ok: true, value });
    }
    for (const text of ['', ' ', '101', '-1', '3.5', '1e2', '삼십']) {
      expect(parseProgressEntry(text), text).toEqual({
        ok: false,
        error: '0부터 100까지 넣어 주세요',
      });
    }
  });
});

describe('repeat setting', () => {
  const rule = (values: Partial<GoalRepeatRule>): GoalRepeatRule =>
    ({
      goal_node_id: uuid(1),
      effective_from: '2027-01-01',
      kind: 'daily',
      weekdays: null,
      times_per_week: null,
      ...values,
    }) as GoalRepeatRule;

  it('names each kind of rule and turns the form into one', () => {
    expect(repeatLabel(null)).toBe('없음');
    expect(repeatLabel(rule({}))).toBe('매일');
    expect(repeatLabel(rule({ kind: 'weekdays', weekdays: [5, 1, 3] }))).toBe('월·수·금');
    expect(repeatLabel(rule({ kind: 'weekly_count', times_per_week: 3 }))).toBe('주 3회');
    expect(repeatFormOf(null)).toEqual({ kind: 'none', weekdays: [], times: 3 });
    expect(ruleFromForm({ kind: 'weekdays', weekdays: [], times: 3 })).toMatchObject({ ok: false });
    expect(ruleFromForm({ kind: 'weekdays', weekdays: [5, 1], times: 3 })).toEqual({
      ok: true,
      rule: { kind: 'weekdays', weekdays: [1, 5] },
    });
    expect(ruleFromForm({ kind: 'none', weekdays: [], times: 3 })).toEqual({
      ok: true,
      rule: null,
    });
  });

  it('finds the rule in force among the versions of one goal', () => {
    const versions = [
      rule({}),
      rule({ effective_from: '2027-03-01', kind: 'weekly_count', times_per_week: 2 }),
      rule({ goal_node_id: uuid(2), effective_from: '2027-04-01' }),
    ];
    expect(currentRule(versions, uuid(1), '2027-02-01')?.kind).toBe('daily');
    expect(currentRule(versions, uuid(1), '2027-05-01')?.kind).toBe('weekly_count');
    expect(currentRule(versions, uuid(3), '2027-05-01')).toBeNull();
  });

  it('warns before a typed-in percentage is replaced', () => {
    const daily = { kind: 'daily', weekdays: [], times: 3 } as const;
    expect(repeatNotice(daily, { repeats: false, progress_pct: 60 })).toContain('60%는 지워져요');
    expect(repeatNotice(daily, { repeats: false, progress_pct: 0 })).not.toContain('지워');
    expect(repeatNotice(daily, { repeats: true, progress_pct: 60 })).toBeNull();
    expect(repeatNotice({ ...daily, kind: 'none' }, { repeats: true, progress_pct: 60 })).toContain(
      '한 번 완료하면 끝나는',
    );
  });
});

describe('home copy', () => {
  const picks = (...done: boolean[]) => done.map((value) => ({ done: value }));

  it('says one thing per state', () => {
    const title = (state: Parameters<typeof homeHeadline>[0]) => homeHeadline(state).title;
    expect(
      title({ state: 'first_steps', progress_pct: 0, picks: picks(false, false, false) }),
    ).toBe('오늘은 3개만 시작해 봐요');
    expect(title({ state: 'active', progress_pct: 30, picks: picks(false, true) })).toBe(
      '오늘 할 것이 1개 남았어요',
    );
    expect(homeHeadline({ state: 'active', progress_pct: 30, picks: picks(true) }).kind).toBe(
      'done',
    );
    expect(homeHeadline({ state: 'all_done', progress_pct: 100, picks: [] }).kind).toBe('complete');
    expect(homeHeadline({ state: 'no_actions', progress_pct: 0, picks: [] }).kind).toBe('empty');
  });

  it('gives a row one short line, the most pressing one', () => {
    const base = {
      kind: 'goal',
      done: false,
      days_left: null,
      days_untouched: null,
      progress_pct: 0,
      reason: 'not_started',
      habit_week: null,
      area_title: '건강',
    } as const;
    expect(pickMeta(base)).toEqual({ text: '건강', urgent: false });
    expect(pickMeta({ ...base, done: true })).toBeNull();
    expect(pickMeta({ ...base, progress_pct: 40, reason: 'in_progress' })?.text).toBe('40%');
    expect(pickMeta({ ...base, reason: 'due_soon', days_left: 0 })).toEqual({
      text: '오늘까지',
      urgent: true,
    });
    expect(pickMeta({ ...base, reason: 'overdue', days_left: -2 })?.text).toBe('2일 지남');
    expect(pickMeta({ ...base, reason: 'stale', days_untouched: 23 })?.text).toBe('23일째 그대로');
    expect(
      pickMeta({ ...base, kind: 'habit', reason: 'habit_due', habit_week: { done: 1, target: 3 } })
        ?.text,
    ).toBe('이번 주 3번 중 1번');
    const short = {
      ...base,
      kind: 'habit',
      reason: 'habit_due',
      week_note: '이번 주는 2번만 하면 돼요',
    } as const;
    expect(pickMeta({ ...short, habit_week: { done: 0, target: 2 } })?.text).toBe(short.week_note);
    expect(pickMeta({ ...short, habit_week: { done: 1, target: 2 } })?.text).toBe(
      '이번 주 2번 중 1번',
    );
  });

  it('opens the wanted board, then the later of the last worked on and the newest', () => {
    const item = (n: number, created_at: string, is_archived = false) =>
      ({
        board: { id: uuid(n), created_at, is_archived } as Board,
        achievement_pct: 0,
      }) satisfies BoardSummary;
    const boards = [
      item(1, '2027-01-01T00:00:00Z'),
      item(2, '2027-02-01T00:00:00Z'),
      item(3, '2027-03-01T00:00:00Z', true),
    ];
    const chosen = (
      wanted: string | null,
      last: string | null,
      logged_at = '2027-02-02T00:00:00Z',
    ) =>
      chooseHomeBoard(boards, wanted, last === null ? null : { board_id: last, logged_at })?.board
        .id;
    expect(chosen(uuid(1), uuid(2))).toBe(uuid(1));
    expect(chosen(uuid(3), uuid(1))).toBe(uuid(1));
    expect(chosen(null, null)).toBe(uuid(2));
    // A plan made after the last change opens, until an older one is worked on again.
    expect(chosen(null, uuid(1), '2027-01-31T23:59:59Z')).toBe(uuid(2));
    expect(chosen(null, uuid(1), '2027-02-01T09:00:01+09:00')).toBe(uuid(1));
    expect(chosen(uuid(1), uuid(1), '2027-01-31T00:00:00Z')).toBe(uuid(1));
    // The board worked on last is gone from the list, or archived.
    expect(chosen(null, uuid(3), '2027-03-02T00:00:00Z')).toBe(uuid(2));
    expect(chooseHomeBoard([boards[2]!], null, null)).toBeNull();
  });

  it('sums up the board and formats dates one way', () => {
    expect(boardSummary(9, 64)).toEqual({
      title: '지금까지 9개를 끝냈어요',
      help: '55개 남았어요',
    });
    expect(boardSummary(64, 64).title).toBe('모두 끝냈어요');
    expect(boardSummary(0, 0).title).toBe('아직 적은 목표가 없어요');
    expect(formatDay('2027-03-31', 2027)).toBe('3월 31일');
    expect(formatDay('2028-03-31', 2027)).toBe('2028년 3월 31일');
    expect(formatMoment(new Date(2027, 2, 9, 8, 12).toISOString(), 2027)).toBe('3월 9일 오전 8:12');
    expect(formatMoment(new Date(2027, 2, 9, 12, 5).toISOString(), 2027)).toBe(
      '3월 9일 오후 12:05',
    );
  });
});

describe('goal history', () => {
  const goalId = uuid(1);
  const detail = {
    goals: [{ id: goalId, title: '달리기', progress_pct: 30 }],
    cells: [{ id: uuid(501), goal_node_id: goalId }],
  } as unknown as Parameters<typeof goalHistory>[0];
  const log = (n: number, previous_pct: number, new_pct: number, extra = {}) =>
    ({
      id: uuid(n),
      goal_node_id: goalId,
      previous_pct,
      new_pct,
      delta_note: null,
      habit_date: null,
      habit_checked: null,
      is_undo: false,
      logged_at: `2027-03-${String(n).padStart(2, '0')}T00:00:00Z`,
      ...extra,
    }) as ProgressLog;

  it('hides a change together with its undo and offers undo on the newest only', () => {
    const entries = goalHistory(
      detail,
      [
        log(14, 100, 30, { is_undo: true }),
        log(13, 30, 100),
        log(12, 30, 30, { delta_note: '잘하고 있어요' }),
        log(11, 10, 30),
        log(10, 0, 10),
      ],
      new Set(),
    );
    expect(entries.map((entry) => [entry.text, entry.undo !== null])).toEqual([
      ['잘하고 있어요', false],
      ['10% → 30%', true],
      ['0% → 10%', false],
    ]);
  });

  it('finds the progress from before the last completion', () => {
    expect(progressBeforeDone([log(13, 70, 100), log(12, 0, 100)])).toBe(70);
    expect(progressBeforeDone([])).toBe(0);
  });
});
