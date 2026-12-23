import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyProgressInput,
  buildGoalTree,
  canEditProgressDirectly,
  computeProgress,
  GoalGraphError,
  isConsistent,
  normalizeProgress,
  roundHalfUp,
  statusForPct,
  toggleComplete,
} from '../src/index.js';
import { board, goal, resetIds } from './helpers.js';

beforeEach(resetIds);

describe('goal tree', () => {
  it('orders siblings by position_index and exposes children', () => {
    const core = goal('core', null);
    const b = goal('sub', core, { position_index: 2 });
    const a = goal('sub', core, { position_index: 1 });
    const tree = buildGoalTree([core, b, a]);
    expect(tree.roots).toEqual([core]);
    expect(tree.childrenOf(core.id)).toEqual([a, b]);
    expect(tree.childrenOf(a.id)).toEqual([]);
    expect(tree.size).toBe(3);
  });

  it('rejects duplicate ids, unknown parents and cycles', () => {
    const core = goal('core', null);
    expect(() => buildGoalTree([core, core])).toThrow(GoalGraphError);
    const orphan = goal('sub', core);
    expect(() => buildGoalTree([orphan])).toThrow(/unknown parent/);
    const x = goal('sub', null);
    const y = goal('sub', x);
    expect(() => buildGoalTree([{ ...x, parent_goal_id: y.id }, y])).toThrow(/cycle/);
  });
});

describe('rounding and status', () => {
  it('rounds .5 up', () => {
    expect(roundHalfUp(37.5)).toBe(38);
    expect(roundHalfUp(37.49)).toBe(37);
    expect(roundHalfUp(0.5)).toBe(1);
    expect(roundHalfUp(99.5)).toBe(100);
  });

  it('derives status from a percentage', () => {
    expect(statusForPct(0)).toBe('todo');
    expect(statusForPct(1)).toBe('in_progress');
    expect(statusForPct(99)).toBe('in_progress');
    expect(statusForPct(100)).toBe('done');
  });

  it('knows which pairs are consistent', () => {
    expect(isConsistent({ status: 'done', progress_pct: 100 })).toBe(true);
    expect(isConsistent({ status: 'done', progress_pct: 80 })).toBe(false);
    expect(isConsistent({ status: 'in_progress', progress_pct: 100 })).toBe(false);
    expect(isConsistent({ status: 'todo', progress_pct: 0 })).toBe(true);
    expect(isConsistent({ status: 'todo', progress_pct: 10 })).toBe(false);
    expect(isConsistent({ status: 'in_progress', progress_pct: 0 })).toBe(true);
  });

  it('repairs inconsistent pairs, percentage first', () => {
    expect(normalizeProgress({ status: 'todo', progress_pct: 100 })).toEqual({
      status: 'done',
      progress_pct: 100,
    });
    expect(normalizeProgress({ status: 'done', progress_pct: 40 })).toEqual({
      status: 'in_progress',
      progress_pct: 40,
    });
    expect(normalizeProgress({ status: 'done', progress_pct: 0 })).toEqual({
      status: 'todo',
      progress_pct: 0,
    });
    expect(normalizeProgress({ status: 'todo', progress_pct: 5 })).toEqual({
      status: 'in_progress',
      progress_pct: 5,
    });
  });
});

describe('direct progress input', () => {
  const todo = { status: 'todo', progress_pct: 0 } as const;
  const half = { status: 'in_progress', progress_pct: 50 } as const;
  const done = { status: 'done', progress_pct: 100 } as const;

  it('a percentage alone sets the matching status', () => {
    expect(applyProgressInput(todo, { progress_pct: 60 })).toEqual({
      status: 'in_progress',
      progress_pct: 60,
    });
    expect(applyProgressInput(half, { progress_pct: 100 })).toEqual(done);
    expect(applyProgressInput(done, { progress_pct: 70 })).toEqual({
      status: 'in_progress',
      progress_pct: 70,
    });
  });

  it('lowering to 0 keeps in_progress, otherwise becomes todo', () => {
    expect(applyProgressInput(half, { progress_pct: 0 })).toEqual({
      status: 'in_progress',
      progress_pct: 0,
    });
    expect(applyProgressInput(done, { progress_pct: 0 })).toEqual(todo);
    expect(applyProgressInput(todo, { progress_pct: 0 })).toEqual(todo);
  });

  it('status done sets 100 and status todo sets 0', () => {
    expect(applyProgressInput(half, { status: 'done' })).toEqual(done);
    expect(applyProgressInput(half, { status: 'todo' })).toEqual(todo);
    expect(applyProgressInput(half, { status: 'done', progress_pct: 30 })).toEqual(done);
  });

  it('status in_progress keeps the value below 100', () => {
    expect(applyProgressInput(todo, { status: 'in_progress' })).toEqual({
      status: 'in_progress',
      progress_pct: 0,
    });
    expect(applyProgressInput(done, { status: 'in_progress' })).toEqual({
      status: 'in_progress',
      progress_pct: 99,
    });
    expect(applyProgressInput(todo, { status: 'in_progress', progress_pct: 100 })).toEqual(done);
  });

  it('clamps and rounds the input', () => {
    expect(applyProgressInput(todo, { progress_pct: 250 })).toEqual(done);
    expect(applyProgressInput(half, { progress_pct: -5 }).progress_pct).toBe(0);
    expect(applyProgressInput(todo, { progress_pct: 33.5 }).progress_pct).toBe(34);
    expect(() => applyProgressInput(todo, { progress_pct: Number.NaN })).toThrow(RangeError);
  });

  it('toggles complete', () => {
    expect(toggleComplete(half)).toEqual(done);
    expect(toggleComplete(done)).toEqual(todo);
  });
});

describe('computed progress (PRD 4.4)', () => {
  it('an empty board is 0% and todo', () => {
    const core = goal('core', null);
    const progress = computeProgress(buildGoalTree([core]));
    expect(progress.get(core.id)).toMatchObject({
      progress_pct: 0,
      status: 'todo',
      derived: false,
    });
  });

  it('a goal without children keeps its own value at any depth', () => {
    const core = goal('core', null, { progress_pct: 30 });
    expect(computeProgress(buildGoalTree([core])).get(core.id)).toMatchObject({
      progress_pct: 30,
      derived: false,
    });

    resetIds();
    const fixture = board(1, [0]);
    const sub = { ...fixture.subs[0]!, progress_pct: 60, status: 'in_progress' as const };
    const progress = computeProgress(buildGoalTree([fixture.core, sub]));
    expect(progress.get(sub.id)).toMatchObject({ progress_pct: 60, derived: false });
    // core has one child out of 8 slots: 60 / 8 = 7.5 -> 8
    expect(progress.get(fixture.core.id)).toMatchObject({ progress_pct: 8, derived: true });
  });

  it('a goal with children averages its 8 slots; empty slots count as 0%', () => {
    const fixture = board(1, [3], () => 100);
    const progress = computeProgress(buildGoalTree(fixture.nodes));
    const sub = progress.get(fixture.subs[0]!.id)!;
    expect(sub.exact).toBe(37.5);
    expect(sub.progress_pct).toBe(38);
    expect(sub).toMatchObject({ status: 'in_progress', derived: true, childCount: 3 });
  });

  it('ignores the stored value of a goal that has children', () => {
    const fixture = board(1, [1], () => 0);
    const nodes = fixture.nodes.map((node) =>
      node.id === fixture.subs[0]!.id
        ? { ...node, progress_pct: 90, status: 'in_progress' as const }
        : node,
    );
    expect(computeProgress(buildGoalTree(nodes)).get(fixture.subs[0]!.id)!.progress_pct).toBe(0);
  });

  it('averages unrounded child values', () => {
    // four sub goals with one finished action each: 12.5 exact, shown as 13
    const fixture = board(4, [1, 1, 1, 1], () => 100);
    const progress = computeProgress(buildGoalTree(fixture.nodes));
    for (const sub of fixture.subs) expect(progress.get(sub.id)!.progress_pct).toBe(13);
    // exact: (12.5 * 4) / 8 = 6.25 -> 6 (rounded children would give 6.5 -> 7)
    expect(progress.get(fixture.core.id)!.progress_pct).toBe(6);
  });

  it('a full board at 100% is done everywhere', () => {
    const fixture = board(8, [], () => 100);
    const progress = computeProgress(buildGoalTree(fixture.nodes));
    expect(progress.get(fixture.core.id)).toMatchObject({ progress_pct: 100, status: 'done' });
    for (const sub of fixture.subs) {
      expect(progress.get(sub.id)).toMatchObject({ progress_pct: 100, status: 'done' });
    }
  });

  it('on a full board the core value equals the 73-cell average', () => {
    const fixture = board(8, [], (s, a) => (s * 17 + a * 29) % 101);
    const progress = computeProgress(buildGoalTree(fixture.nodes));
    expect(progress.size).toBe(73);
    const sumOfAll = [...progress.values()].reduce((sum, item) => sum + item.exact, 0);
    const core = progress.get(fixture.core.id)!;
    expect(sumOfAll / 73).toBeCloseTo(core.exact, 10);
    const leafAverage =
      fixture.actions.flat().reduce((sum, node) => sum + node.progress_pct, 0) / 64;
    expect(core.exact).toBeCloseTo(leafAverage, 10);
  });

  it('divides by the child count when a parent has more children than slots', () => {
    const fixture = board(1, [10], () => 50);
    const progress = computeProgress(buildGoalTree(fixture.nodes));
    expect(progress.get(fixture.subs[0]!.id)!.progress_pct).toBe(50);
  });

  it('allows direct input only for goals without children', () => {
    const fixture = board(2, [2, 0]);
    const tree = buildGoalTree(fixture.nodes);
    expect(canEditProgressDirectly(tree, fixture.core.id)).toBe(false);
    expect(canEditProgressDirectly(tree, fixture.subs[0]!.id)).toBe(false);
    expect(canEditProgressDirectly(tree, fixture.subs[1]!.id)).toBe(true);
    expect(canEditProgressDirectly(tree, fixture.actions[0]![0]!.id)).toBe(true);
    expect(canEditProgressDirectly(tree, 'missing')).toBe(false);
  });
});
