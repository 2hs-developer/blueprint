import { mandalartProjector, mindmapProjector } from '@blueprint/core';
import type { Board, BoardView, Cell, GoalLevel, GoalNode } from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  changedFields,
  countDescendants,
  createBoardsApi,
  createPlan,
  createRendererRegistry,
  startPlan,
  defaultPlanYear,
  describeLog,
  deviceClock,
  draftOf,
  goalDraftError,
  newPlanBlocker,
  openBoard,
  planFromInput,
  previewProgress,
  repeatsOfPlan,
  shelveBoards,
  suggestRepeat,
  targetOfSquare,
  titleProblem,
  type BoardDetail,
  type BoardSummary,
} from '../src/index.js';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOW = '2027-01-01T00:00:00+00:00';
const USER = uuid(900);
const BOARD = uuid(1);

function board(overrides: Partial<Board> = {}): Board {
  return {
    id: BOARD,
    user_id: USER,
    title: '2027 계획',
    year: 2027,
    period_start: null,
    period_end: null,
    theme_color: null,
    is_archived: false,
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  };
}

/** A goal and its mandalart cell (cell id = goal id + 500). */
function goal(
  n: number,
  level: GoalLevel,
  parent: number | null,
  position: number,
  progress = 0,
): { goal: GoalNode; cell: Cell } {
  const status = progress >= 100 ? 'done' : progress > 0 ? 'in_progress' : 'todo';
  const shared = {
    board_id: BOARD,
    level,
    title: `목표 ${n}`,
    memo: null,
    color: null,
    status,
    progress_pct: progress,
    target_date: null,
    position_index: position,
    updated_at: NOW,
    updated_by: 'user',
  } as const;
  return {
    goal: {
      ...shared,
      id: uuid(n),
      user_id: USER,
      parent_goal_id: parent === null ? null : uuid(parent),
      period: null,
      created_at: NOW,
    },
    cell: {
      ...shared,
      id: uuid(n + 500),
      goal_node_id: uuid(n),
      parent_cell_id: parent === null ? null : uuid(parent + 500),
    },
  };
}

/** Core (10) -> sub at slot 0 (11) with actions at 0 (100%) and 1 (50%); sub at slot 8 (12) at 40%. */
function detail(): BoardDetail {
  const rows = [
    goal(10, 'core', null, 4),
    goal(11, 'sub', 10, 0),
    goal(12, 'sub', 10, 8, 40),
    goal(21, 'action', 11, 0, 100),
    goal(22, 'action', 11, 1, 50),
  ];
  const view: BoardView = {
    id: uuid(700),
    board_id: BOARD,
    user_id: USER,
    view_type: 'mandalart',
    title: '만다라트',
    is_default: true,
    config: {},
    created_at: NOW,
    updated_at: NOW,
  };
  return {
    board: board(),
    views: [view],
    goals: rows.map((row) => row.goal),
    cells: rows.map((row) => row.cell),
  };
}

const registry = () => {
  const made = createRendererRegistry<string>();
  made.register({ viewType: 'mandalart', projector: mandalartProjector, component: 'Mandalart' });
  return made;
};

describe('view renderer registry', () => {
  it('lists every view and marks only registered ones as available', () => {
    const catalog = registry().catalog();
    expect(catalog.map((entry) => entry.viewType)).toEqual([
      'mandalart',
      'quarterly_roadmap',
      'monthly_roadmap',
      'okr',
      'eisenhower',
      'routine_table',
      'mindmap',
      'task_list',
    ]);
    expect(catalog.filter((entry) => entry.available).map((entry) => entry.name)).toEqual([
      '9칸 표',
    ]);
  });

  it('accepts a new view without touching the others, and refuses duplicates', () => {
    const made = registry();
    made.register({
      viewType: 'okr',
      projector: {
        viewType: 'okr',
        parseConfig: () => ({}),
        project: (nodes) => ({ objectives: nodes.length }),
      },
      component: 'Okr',
    });
    expect(made.get('okr')?.component).toBe('Okr');
    expect(made.catalog().filter((entry) => entry.available)).toHaveLength(2);
    expect(() =>
      made.register({ viewType: 'mandalart', projector: mandalartProjector, component: 'Again' }),
    ).toThrow(/already registered/);
    expect(() =>
      made.register({ viewType: 'mindmap', projector: mandalartProjector, component: 'Wrong' }),
    ).toThrow(/does not match/);
  });
});

describe('board model', () => {
  it('projects a board through its view with the same numbers as packages/core', () => {
    const open = openBoard(detail(), registry())!;
    expect(open.renderer.component).toBe('Mandalart');
    const area = open.projection.areas.find((item) => item.position_index === 0)!;
    // (100 + 50 + six empty squares) / 8 = 18.75 -> 19 (PRD 4.4)
    expect(area.sub.progress_pct).toBe(19);
    expect(area.sub.derived).toBe(true);
    // (18.75 + 40 + six empty areas) / 8 = 7.34 -> 7
    expect(open.projection.core.progress_pct).toBe(7);
    expect(open.projection.total_cells).toBe(73);
    expect(open.projection.filled_cells).toBe(5);
    // The second sub goal sits where its cell says: slot 8.
    expect(open.projection.areas.find((item) => item.position_index === 8)!.sub.goal?.id).toBe(
      uuid(12),
    );
  });

  it('opens a view that has no renderer yet as 9칸 표, leaving the goals alone', () => {
    const data = detail();
    data.views = [{ ...data.views[0]!, view_type: 'okr' }];
    const open = openBoard(data, registry())!;
    expect(open.renderer.viewType).toBe('mandalart');
    expect(open.projection.filled_cells).toBe(5);
    expect(data.goals).toHaveLength(5);
  });

  it('opens the default or a requested format, always with the 73 squares beside it', () => {
    const made = registry();
    made.register({ viewType: 'mindmap', projector: mindmapProjector, component: 'Mindmap' });
    const data = detail();
    data.views = [
      { ...data.views[0]!, is_default: false },
      { ...data.views[0]!, id: uuid(701), view_type: 'mindmap' },
    ];
    const map = openBoard(data, made)!;
    expect(map.renderer.component).toBe('Mindmap');
    expect(map.layout).toMatchObject({ open_area: { goal: { id: uuid(11) } } });
    expect(map.projection.total_cells).toBe(73);
    // The goals are referenced, not copied.
    expect(map.projection.core.goal).toBe(data.goals[0]);
    const table = openBoard(data, made, 'mandalart')!;
    expect(table.renderer.component).toBe('Mandalart');
    expect(table.layout).toBe(table.projection);
  });

  it('counts the way the caller says, in the layout and in the squares', () => {
    const made = registry();
    made.register({ viewType: 'mindmap', projector: mindmapProjector, component: 'Mindmap' });
    for (const format of ['mandalart', 'mindmap'] as const) {
      const open = openBoard(detail(), made, format, { countBy: 'items' })!;
      const area = open.projection.areas.find((item) => item.position_index === 0)!;
      // (100 + 50) / 2: the empty squares do not count.
      expect(area.achievement_pct).toBe(75);
      expect(openBoard(detail(), made, format)!.projection.achievement_pct).toBe(7);
    }
  });

  it('turns a tap on a square into edit, add or a reason', () => {
    const data = detail();
    const { projection } = openBoard(data, registry())!;
    const area0 = projection.areas.find((item) => item.position_index === 0)!;
    const area3 = projection.areas.find((item) => item.position_index === 3)!;

    expect(targetOfSquare(data, projection, area0.sub)).toMatchObject({
      kind: 'edit',
      derived: true,
      cell: { id: uuid(511) },
    });
    const filledAction = area0.actions.find((square) => square.position_index === 1)!;
    expect(targetOfSquare(data, projection, filledAction)).toMatchObject({
      kind: 'edit',
      derived: false,
    });
    const emptyAction = area0.actions.find((square) => square.position_index === 5)!;
    expect(targetOfSquare(data, projection, emptyAction)).toEqual({
      kind: 'add',
      level: 'action',
      parentCellId: uuid(511),
      position: 5,
    });
    expect(targetOfSquare(data, projection, area3.sub)).toEqual({
      kind: 'add',
      level: 'sub',
      parentCellId: uuid(510),
      position: 3,
    });
    expect(targetOfSquare(data, projection, area3.actions[0]!)).toMatchObject({ kind: 'blocked' });
  });

  it('counts the goals a delete would take along', () => {
    const { goals } = detail();
    expect(countDescendants(goals, uuid(10))).toBe(4);
    expect(countDescendants(goals, uuid(11))).toBe(2);
    expect(countDescendants(goals, uuid(21))).toBe(0);
  });

  it('shelves boards by year and archive', () => {
    const list: BoardSummary[] = [
      { board: board({ id: uuid(1), year: 2027 }), achievement_pct: 42 },
      { board: board({ id: uuid(2), year: 2026 }), achievement_pct: 88 },
      { board: board({ id: uuid(3), year: 2026, is_archived: true }), achievement_pct: 10 },
    ];
    const all = shelveBoards(list, null);
    expect(all.years).toEqual([2027, 2026]);
    expect(all.showYearFilter).toBe(true);
    expect(all.active).toHaveLength(2);
    expect(all.archived).toHaveLength(1);
    const only2026 = shelveBoards(list, 2026);
    expect(only2026.active.map((item) => item.board.id)).toEqual([uuid(2)]);
    expect(shelveBoards(list.slice(0, 1), null).showYearFilter).toBe(false);
  });

  it('explains a disabled "next" and builds a board from the input', () => {
    expect(defaultPlanYear(new Date(2026, 11, 24))).toBe(2027);
    expect(defaultPlanYear(new Date(2027, 5, 1))).toBe(2027);
    expect(newPlanBlocker('  ')).toBe('한두 줄만 적어 주세요.');
    expect(newPlanBlocker('건강')).toBe('조금만 더 적어 주세요. 예: 살 빼고 싶어');
    expect(newPlanBlocker('살   뺄')).not.toBeNull();
    expect(newPlanBlocker('살 빼기')).toBeNull();
    expect(newPlanBlocker('살 빼고 싶어')).toBeNull();
    expect(newPlanBlocker('건강하게 한 해 보내기')).toBeNull();
    const short = planFromInput('  건강하게   한 해 보내기 ', 2027);
    expect(short).toEqual({
      title: '건강하게 한 해 보내기',
      year: 2027,
      core_goal: '건강하게 한 해 보내기',
      memo: null,
    });
  });

  it('never cuts a title: long text goes to the memo in full', () => {
    const sentence = '올해는 건강 챙기면서 이직 준비를 하고 돈도 좀 모으고 싶어';
    expect(planFromInput(sentence, 2027)).toMatchObject({
      title: '나의 2027년 계획',
      core_goal: sentence,
      memo: null,
    });
    const long = '가'.repeat(120);
    expect(planFromInput(long, 2027)).toMatchObject({
      title: '나의 2027년 계획',
      core_goal: '나의 2027년 계획',
      memo: long,
    });
  });

  it('limits new titles by kind but leaves an old long one alone', () => {
    expect(titleProblem('sub', '건강')).toBeNull();
    expect(titleProblem('sub', '가'.repeat(11))).toBe('10자까지 적을 수 있어요.');
    expect(titleProblem('action', '  ')).toBe('한 글자 이상 적어 주세요.');
    expect(titleProblem('action', '가'.repeat(80), '가'.repeat(80))).toBeNull();
  });

  it('sends only changed fields and validates the draft', () => {
    const target = { ...detail().goals[1]!, memo: '기존 메모', target_date: '2027-03-31' };
    const draft = draftOf(target);
    expect(changedFields(target, draft)).toEqual({});
    expect(
      changedFields(target, { ...draft, title: ' 새 제목 ', memo: '', target_date: null }),
    ).toEqual({ title: '새 제목', memo: null, target_date: null });
    expect(changedFields(target, { ...draft, color: '#2B59FF' })).toEqual({ color: '#2B59FF' });
    expect(goalDraftError({ ...draft, title: '  ' })).toBe('목표를 입력해 주세요.');
    expect(goalDraftError(draft)).toBeNull();
  });

  it('keeps status and progress consistent and says what it adjusted', () => {
    const current = { status: 'in_progress', progress_pct: 60 } as const;
    expect(previewProgress(current, { status: 'done' })).toEqual({
      status: 'done',
      progress_pct: 100,
      notice: '진행률을 100%로 맞췄어요',
    });
    // A percentage alone: 100 means done; 0 keeps 'in progress' (PRD 4.4-6).
    expect(previewProgress(current, { progress_pct: 100 })).toEqual({
      status: 'done',
      progress_pct: 100,
      notice: "상태를 '완료'(으)로 맞췄어요",
    });
    expect(previewProgress(current, { progress_pct: 0 })).toMatchObject({
      status: 'in_progress',
      notice: null,
    });
    expect(previewProgress(current, { progress_pct: 70 })).toEqual({
      status: 'in_progress',
      progress_pct: 70,
      notice: null,
    });
    expect(
      describeLog({
        id: uuid(1),
        cell_id: null,
        goal_node_id: uuid(2),
        delta_note: null,
        previous_pct: 30,
        new_pct: 60,
        source: 'mcp',
        habit_date: null,
        habit_checked: null,
        is_undo: false,
        logged_at: NOW,
      }),
    ).toBe('30% → 60% · AI');
    const habitLog = {
      id: uuid(1),
      cell_id: null,
      goal_node_id: uuid(2),
      delta_note: null,
      previous_pct: 3,
      new_pct: 3,
      source: 'web',
      habit_date: '2027-01-04',
      is_undo: false,
      logged_at: NOW,
    } as const;
    expect(describeLog({ ...habitLog, habit_checked: true })).toBe('1월 4일 체크 · 웹');
    expect(describeLog({ ...habitLog, habit_checked: false })).toBe('1월 4일 체크 해제 · 웹');
  });
});

describe('boards api', () => {
  function fake(results: Record<string, unknown> = {}) {
    const calls: { target: string; method: string; args: unknown[] }[] = [];
    const builder = (table: string) => {
      const result = results[table] ?? { data: [], error: null };
      const chain: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'order', 'limit', 'update', 'delete']) {
        chain[method] = (...args: unknown[]) => {
          calls.push({ target: table, method, args });
          return chain;
        };
      }
      chain.maybeSingle = async () => result;
      chain.then = (resolve: (value: unknown) => unknown) => resolve(result);
      return chain;
    };
    const client = {
      from: builder,
      rpc: async (fn: string, args: unknown) => {
        calls.push({ target: fn, method: 'rpc', args: [args] });
        return results[fn] ?? { data: null, error: null };
      },
    };
    return { api: createBoardsApi(client as unknown as SupabaseClient, 'web'), calls };
  }

  it('lists boards with the core goal progress as the achievement', async () => {
    const { api } = fake({
      boards: { data: [board(), board({ id: uuid(2), title: '빈 보드' })], error: null },
      cells: { data: [{ board_id: BOARD, progress_pct: 42 }], error: null },
    });
    expect((await api.listBoards()).map((item) => item.achievement_pct)).toEqual([42, 0]);
  });

  it('leaves out a view this version does not know instead of failing', async () => {
    const [known] = detail().views;
    const { api } = fake({
      boards: { data: board(), error: null },
      board_views: {
        data: [
          { ...known, is_default: false },
          { ...known, id: uuid(701), view_type: 'timeline' },
        ],
        error: null,
      },
    });
    expect((await api.getBoard(BOARD))?.views.map((item) => item.view_type)).toEqual(['mandalart']);
  });

  it('records where a progress change was made and never sends empty notes', async () => {
    const saved = goal(21, 'action', 11, 0, 80).cell;
    const { api, calls } = fake({ update_progress: { data: saved, error: null } });
    await api.saveProgress(saved.id, { progress_pct: 80, note: '  ' });
    expect(calls[0]).toEqual({
      target: 'update_progress',
      method: 'rpc',
      args: [
        { p_cell_id: saved.id, p_progress_pct: 80, p_status: null, p_note: null, p_source: 'web' },
      ],
    });
  });

  it('writes goals only through the database functions', async () => {
    const saved = goal(22, 'action', 11, 1).cell;
    const { api, calls } = fake({ upsert_cell: { data: saved, error: null } });
    await api.saveGoal(BOARD, saved.id, { title: '새 제목' });
    await api.addGoal(BOARD, { level: 'action', parentCellId: uuid(511), position: 5 }, '새 목표');
    await api.deleteGoal(saved.id);
    expect(calls.map((call) => call.target)).toEqual(['upsert_cell', 'upsert_cell', 'delete_cell']);
    expect(calls[1]!.args[0]).toMatchObject({
      p_level: 'action',
      p_parent_id: uuid(511),
      p_position_index: 5,
      p_fields: { title: '새 목표' },
    });
  });

  it('treats a missing or malformed board id as not found, and maps database errors', async () => {
    expect(await fake({ boards: { data: null, error: null } }).api.getBoard(uuid(9))).toBeNull();
    expect(
      await fake({
        boards: { data: null, error: { code: '22P02', message: 'invalid uuid' } },
      }).api.getBoard('x'),
    ).toBeNull();
    const failing = fake({
      update_progress: { data: null, error: { message: 'derived_progress_locked: has children' } },
    });
    await expect(failing.api.saveProgress(uuid(1), { progress_pct: 10 })).rejects.toMatchObject({
      code: 'invalid_input',
    });
  });
});

describe('starting a plan with the in-app AI', () => {
  const DRAFT = {
    core_goal: '건강하게 한 해 보내기',
    sub_goals: [{ title: '운동', actions: ['주 3회 달리기'] }],
  };
  function setup(invoke: () => Promise<{ data: unknown; error: unknown }>) {
    const created: unknown[] = [];
    const client = {
      functions: { invoke },
      rpc: async (_fn: string, args: unknown) => {
        created.push(args);
        return { data: uuid(77), error: null };
      },
    } as unknown as SupabaseClient;
    return { client, api: createBoardsApi(client, 'web'), created };
  }

  it('creates the board with the draft when the AI answers', async () => {
    const { client, api, created } = setup(async () => ({ data: { draft: DRAFT }, error: null }));
    expect(await startPlan(client, api, '건강하게 한 해 보내기', 2027)).toEqual({
      boardId: uuid(77),
      drafted: true,
    });
    expect(created[0]).toMatchObject({ p_year: 2027, p_sub_goals: DRAFT.sub_goals });
  });

  it('sends the repeats that drafted titles state, with the local date', async () => {
    const draft = {
      core_goal: '건강하게 한 해 보내기',
      sub_goals: [
        { title: '매일 건강' },
        { title: '운동', actions: ['10km 완주하기', '주 3회 달리기', '매일 스트레칭하기'] },
      ],
    };
    const { client, api, created } = setup(async () => ({ data: { draft }, error: null }));
    await startPlan(client, api, '건강하게 한 해 보내기', 2027);
    expect(created[0]).toMatchObject({
      p_sub_goals: draft.sub_goals,
      p_repeats: [
        { sub: 1, action: 1, rule: { kind: 'weekly_count', times_per_week: 3 } },
        { sub: 1, action: 2, rule: { kind: 'daily' } },
      ],
      p_repeats_from: deviceClock().today,
    });
    expect(repeatsOfPlan({ year: 2099, sub_goals: draft.sub_goals }, '2027-01-01')).toEqual([]);
  });

  it('sends no repeat arguments for a plan without any', async () => {
    const { api, created } = setup(async () => ({ data: null, error: null }));
    await createPlan(api, planFromInput('매일 달리기', 2027));
    expect(created[0]).not.toHaveProperty('p_repeats');
    expect(created[0]).not.toHaveProperty('p_repeats_from');
  });

  it('suggests a repeat for a goal typed by hand', () => {
    expect(suggestRepeat('매일 걷기')).toEqual({
      rule: { kind: 'daily' },
      question: '매일 반복으로 해 둘까요?',
    });
    expect(suggestRepeat('주 세 번 걷기')?.question).toBe('주 3회 반복으로 해 둘까요?');
    expect(suggestRepeat('매주 월수금 걷기')?.question).toBe('월·수·금 반복으로 해 둘까요?');
    expect(suggestRepeat('이력서 쓰기')).toBeNull();
  });

  it('still creates the board, empty, whenever the draft fails', async () => {
    const cases: [() => Promise<{ data: unknown; error: unknown }>, string][] = [
      [
        async () => ({ data: { draft: null, reason: 'rate_limited' }, error: null }),
        'rate_limited',
      ],
      [async () => ({ data: null, error: { message: 'Function not found' } }), 'provider_error'],
      [async () => ({ data: { something: 'else' }, error: null }), 'provider_error'],
      [
        async () => {
          throw new Error('Failed to fetch');
        },
        'provider_error',
      ],
    ];
    for (const [invoke, reason] of cases) {
      const { client, api, created } = setup(invoke);
      expect(await startPlan(client, api, '건강하게 한 해 보내기', 2027)).toEqual({
        boardId: uuid(77),
        drafted: false,
        reason,
      });
      expect(created[0]).toMatchObject({ p_core_goal: '건강하게 한 해 보내기', p_sub_goals: [] });
    }
  });
});
