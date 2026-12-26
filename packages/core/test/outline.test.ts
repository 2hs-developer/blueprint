import type { BoardDraft } from '@blueprint/shared-types';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  goalsFromDraft,
  mindmapProjector,
  projectMandalart,
  projectMindmap,
  projectTaskList,
  taskListProjector,
} from '../src/index.js';
import { board, deepFreeze, resetIds } from './helpers.js';

beforeEach(resetIds);

describe('task list', () => {
  it('lists a full board in board order with the mandalart numbers', () => {
    const fixture = board(8, [], (s, a) => (s === 0 ? 100 : a * 10));
    const nodes = deepFreeze(fixture.nodes);
    const list = projectTaskList(nodes);
    const mandalart = projectMandalart(nodes);
    expect(list.core?.goal).toBe(fixture.core);
    expect(list.areas.map((area) => area.goal)).toEqual(fixture.subs);
    list.areas.forEach((area, index) => {
      expect(area.actions.map((item) => item.goal)).toEqual(fixture.actions[index]);
      expect(area.progress_pct).toBe(mandalart.areas[index]!.achievement_pct);
    });
    expect(list.areas[0]).toMatchObject({ progress_pct: 100, status: 'done', derived: true });
    expect(list.areas[1]!.actions[3]).toMatchObject({
      progress_pct: 30,
      status: 'in_progress',
      derived: false,
    });
    expect(list.achievement_pct).toBe(mandalart.achievement_pct);
    expect([list.total_actions, list.done_actions]).toEqual([64, 8]);
  });

  it('skips empty places, keeps areas without actions, and follows the placements', () => {
    const fixture = board(3, [2, 0, 1]);
    const [a, b, c] = fixture.subs.map((sub) => sub.id) as [string, string, string];
    const [first, second] = fixture.actions[0]!.map((action) => action.id) as [string, string];
    const list = projectTaskList(fixture.nodes, {
      placements: { [a]: 8, [b]: 2, [c]: 0, [first]: 7, [second]: 1 },
    });
    expect(list.areas.map((area) => [area.goal.id, area.position_index])).toEqual([
      [c, 0],
      [b, 2],
      [a, 8],
    ]);
    expect(list.areas[1]!.actions).toEqual([]);
    expect(list.areas[2]!.actions.map((item) => item.goal.id)).toEqual([second, first]);
    expect(list.total_actions).toBe(3);
  });

  it('works on an empty graph', () => {
    expect(projectTaskList([])).toEqual({
      core: null,
      areas: [],
      achievement_pct: 0,
      total_actions: 0,
      done_actions: 0,
      overflow: [],
    });
  });
});

describe('mindmap', () => {
  it('opens the first area unless another one is asked for', () => {
    const fixture = board(8, [], () => 50);
    const map = projectMindmap(fixture.nodes);
    expect(map.core?.goal).toBe(fixture.core);
    expect(map.areas).toHaveLength(8);
    expect(map.open_area).toBe(map.areas[0]);
    const other = projectMindmap(fixture.nodes, { open_area_id: fixture.subs[5]!.id });
    expect(other.open_area?.goal).toBe(fixture.subs[5]);
    expect(other.open_area?.actions.map((item) => item.goal)).toEqual(fixture.actions[5]);
    expect(other.areas.filter((area) => area.open)).toHaveLength(1);
    expect(other.achievement_pct).toBe(50);
  });

  it('falls back to the first filled area for an unknown id, and to null without areas', () => {
    const fixture = board(2, [0, 1]);
    const placements = { [fixture.subs[0]!.id]: 6, [fixture.subs[1]!.id]: 3 };
    const map = projectMindmap(fixture.nodes, { placements, open_area_id: 'gone' });
    expect(map.open_area?.goal).toBe(fixture.subs[1]);
    expect(projectMindmap([fixture.core])).toMatchObject({ areas: [], open_area: null });
  });
});

describe('an unsaved draft', () => {
  const long = '아주 긴 목표 '.repeat(25).trim();
  const draft: BoardDraft = {
    core_goal: long,
    sub_goals: [
      ...Array.from({ length: 7 }, (_, s) => ({
        title: `영역 ${s}`,
        actions: Array.from({ length: 8 }, (_, a) => `할 일 ${s}-${a}`),
      })),
      { title: `${long}!`, actions: [`${long}?`] },
    ],
  };

  it('goes through all three projectors in draft order, long titles whole', () => {
    const goals = goalsFromDraft(draft);
    const expected = draft.sub_goals!.map((sub) => [sub.title, ...sub.actions!]);
    const list = projectTaskList(goals);
    const map = projectMindmap(goals, { open_area_id: goals.at(-1)!.parent_goal_id! });
    for (const { areas } of [list, map]) {
      expect(
        areas.map((area) => [area.goal.title, ...area.actions.map((item) => item.goal.title)]),
      ).toEqual(expected);
    }
    expect(list.core?.goal.title).toBe(long);
    expect(map.open_area?.actions[0]?.goal.title).toBe(`${long}?`);
    expect(list.achievement_pct).toBe(0);
    const mandalart = projectMandalart(goals);
    expect(mandalart.filled_cells).toBe(1 + 8 + 57);
    expect(mandalart.overflow).toEqual([]);
  });

  it('handles a draft with only a core goal, and gives the same ids each time', () => {
    const goals = goalsFromDraft({ core_goal: '하나' });
    expect(goals).toHaveLength(1);
    expect(projectTaskList(goals).areas).toEqual([]);
    expect(goalsFromDraft(draft)).toEqual(goalsFromDraft(draft));
  });

  it('has ids the view configs accept', () => {
    const area = goalsFromDraft(draft)[1]!;
    expect(mindmapProjector.parseConfig({ open_area_id: area.id })).toEqual({
      open_area_id: area.id,
    });
    expect(taskListProjector.parseConfig(null)).toEqual({});
  });
});
