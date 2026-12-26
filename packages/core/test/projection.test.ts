import {
  BELOW_BOARD_POSITION,
  MANDALART_SLOT_POSITIONS,
  ViewTypeSchema,
  type BoardView,
} from '@blueprint/shared-types';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addBoardView,
  assignSlots,
  createDefaultViewRegistry,
  createViewRegistry,
  describeSquare,
  findMandalartCell,
  focusBlock,
  GoalGraphError,
  mandalartProjector,
  placementsFromCells,
  projectMandalart,
  projectMindmap,
  projectTaskList,
  resolveActiveView,
  setDefaultView,
  toGridIndex,
} from '../src/index.js';
import { board, deepFreeze, goal, NOW, resetIds, uuid } from './helpers.js';

beforeEach(resetIds);

describe('mandalart projection', () => {
  it('always yields 73 cells on unique squares, even for an empty graph', () => {
    const projection = projectMandalart([]);
    expect(projection.cells).toHaveLength(73);
    expect(projection.total_cells).toBe(73);
    expect(projection.filled_cells).toBe(0);
    expect(projection.achievement_pct).toBe(0);
    expect(projection.core.goal).toBeNull();
    expect(new Set(projection.cells.map((cell) => toGridIndex(cell.coordinate))).size).toBe(73);
    expect(projection.cells.filter((cell) => cell.level === 'core')).toHaveLength(1);
    expect(projection.cells.filter((cell) => cell.level === 'sub')).toHaveLength(8);
    expect(projection.cells.filter((cell) => cell.level === 'action')).toHaveLength(64);
  });

  it('reproduces a full board as 1 core + 8 sub + 64 action cells', () => {
    const fixture = board(8, [], (s, a) => (s === 0 ? 100 : a * 10));
    const projection = projectMandalart(fixture.nodes);
    expect(projection.filled_cells).toBe(73);
    expect(projection.overflow).toEqual([]);
    expect(projection.core.goal).toBe(fixture.core);
    expect(projection.areas.map((area) => area.position_index)).toEqual([
      ...MANDALART_SLOT_POSITIONS,
    ]);
    projection.areas.forEach((area, index) => {
      expect(area.sub.goal).toBe(fixture.subs[index]);
      expect(area.actions.map((cell) => cell.goal)).toEqual(fixture.actions[index]);
      for (const cell of area.actions) {
        expect(cell.parent_position).toBe(area.position_index);
        expect(describeSquare(cell.coordinate)).toEqual({
          kind: 'action',
          subPosition: area.position_index,
          actionPosition: cell.position_index,
        });
      }
    });
    expect(projection.areas[0]!.achievement_pct).toBe(100);
    expect(projection.areas[0]!.sub.status).toBe('done');
    // (100 * 8 + 7 areas * 35) / 64 = 43.125
    expect(projection.achievement_pct).toBe(43);
    expect(projection.core.derived).toBe(true);
  });

  it('keeps empty cells in place for a partly filled board', () => {
    const fixture = board(2, [3, 0], () => 100);
    const projection = projectMandalart(fixture.nodes);
    expect(projection.filled_cells).toBe(1 + 2 + 3);
    expect(projection.areas[0]!.actions.filter((cell) => cell.goal).length).toBe(3);
    expect(projection.areas[0]!.achievement_pct).toBe(38);
    expect(projection.areas[1]!.sub.derived).toBe(false);
    expect(projection.areas[2]!.sub.goal).toBeNull();
    expect(projection.areas[2]!.actions.every((cell) => cell.goal === null)).toBe(true);
  });

  it('lets the view config place goals; the rest fill free slots in order', () => {
    const fixture = board(3, [0, 0, 0]);
    const [a, b, c] = fixture.subs as [
      (typeof fixture.subs)[0],
      (typeof fixture.subs)[0],
      (typeof fixture.subs)[0],
    ];
    const projection = projectMandalart(fixture.nodes, { placements: { [c.id]: 0, [a.id]: 8 } });
    const at = (position: number) => findMandalartCell(projection, 'sub', position)?.goal;
    expect(at(0)).toBe(c);
    expect(at(8)).toBe(a);
    expect(at(1)).toBe(b);
  });

  it('ignores invalid or duplicate placements', () => {
    const fixture = board(2, [0, 0]);
    const [a, b] = fixture.subs as [(typeof fixture.subs)[0], (typeof fixture.subs)[0]];
    const { slots } = assignSlots([a, b], { [a.id]: 4, [b.id]: 99 });
    expect(slots.get(0)).toBe(a);
    expect(slots.get(1)).toBe(b);
    const same = assignSlots([a, b], { [a.id]: 5, [b.id]: 5 });
    expect(same.slots.get(5)).toBe(a);
    expect(same.slots.get(0)).toBe(b);
  });

  it('reports goals that do not fit instead of dropping them silently', () => {
    const fixture = board(9, [9, 0, 0, 0, 0, 0, 0, 0, 0]);
    const deep = goal('action', fixture.actions[0]![0]!);
    const stray = goal('sub', null);
    const projection = projectMandalart([...fixture.nodes, deep, stray]);
    expect(projection.filled_cells).toBe(1 + 8 + 8);
    expect(projection.overflow).toEqual(
      expect.arrayContaining([fixture.subs[8], fixture.actions[0]![8], deep, stray]),
    );
    expect(projection.overflow).toHaveLength(4);
  });

  it('keeps an area put below the board out of a free slot, and counts it', () => {
    const fixture = board(3, [1, 1, 1]);
    const below = goal('sub', fixture.core, { position_index: BELOW_BOARD_POSITION });
    const done = goal('action', below, { progress_pct: 100 });
    const nodes = [...fixture.nodes, below, done];
    const projection = projectMandalart(nodes, {}, { countBy: 'items' });
    expect(projection.areas.filter((area) => area.sub.goal)).toHaveLength(3);
    expect(projection.more_areas).toEqual([{ goal: below, actions: [done], achievement_pct: 100 }]);
    expect(projection.achievement_pct).toBe(25);
    // The list and the mindmap have room for it.
    const list = projectTaskList(nodes, {}, { countBy: 'items' });
    expect(list).toMatchObject({ total_actions: 4, done_actions: 1, overflow: [] });
    expect(list.areas.at(-1)).toMatchObject({ goal: below, progress_pct: 100, status: 'done' });
    expect(projectMindmap(nodes, { open_area_id: below.id }).open_area?.goal).toBe(below);
  });

  it('rejects a board with two core goals', () => {
    expect(() => projectMandalart([goal('core', null), goal('core', null)])).toThrow(
      GoalGraphError,
    );
  });

  it('finds cells by level and position, and builds the 3x3 focus view', () => {
    const fixture = board(8);
    const projection = projectMandalart(fixture.nodes);
    expect(findMandalartCell(projection, 'core', 4)?.goal).toBe(fixture.core);
    expect(findMandalartCell(projection, 'core', 0)).toBeUndefined();
    expect(findMandalartCell(projection, 'action', 8, 8)?.goal).toBe(fixture.actions[7]![7]);
    expect(findMandalartCell(projection, 'action', 0)).toBeUndefined();
    const focus = focusBlock(projection, 5);
    expect(focus).toHaveLength(9);
    expect(focus[4]?.goal).toBe(fixture.subs[4]);
    expect(focus[0]?.goal).toBe(fixture.actions[4]![0]);
    expect(() => focusBlock(projection, 4)).toThrow(RangeError);
  });
});

describe('views never move goal data', () => {
  const view = (n: number, overrides: Partial<BoardView> = {}): BoardView => ({
    id: uuid(700000 + n),
    board_id: uuid(900002),
    user_id: uuid(900001),
    view_type: 'mandalart',
    title: `view ${n}`,
    is_default: false,
    config: {},
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  });

  it('projects a frozen graph without copying or changing goals', () => {
    const fixture = board(8, [], (s, a) => s * a);
    const frozen = deepFreeze(fixture.nodes);
    const snapshot = JSON.stringify(frozen);
    const first = projectMandalart(frozen);
    const second = projectMandalart(frozen, { placements: { [fixture.subs[0]!.id]: 8 } });
    expect(JSON.stringify(frozen)).toBe(snapshot);
    for (const cell of [...first.cells, ...second.cells]) {
      if (cell.goal) expect(frozen).toContain(cell.goal);
    }
    // a different layout shows the same goals with the same values
    expect(second.achievement_pct).toBe(first.achievement_pct);
    expect(new Set(second.cells.map((cell) => cell.goal?.id))).toEqual(
      new Set(first.cells.map((cell) => cell.goal?.id)),
    );
  });

  it('switching views only touches board_views rows', () => {
    const mandalart = view(1, { is_default: true });
    const okr = view(2, { view_type: 'okr', is_default: true });
    const views = addBoardView([mandalart], okr);
    expect(views.map((item) => [item.view_type, item.is_default])).toEqual([
      ['mandalart', false],
      ['okr', true],
    ]);
    expect(mandalart.is_default).toBe(true);
    const back = setDefaultView(views, mandalart.id);
    expect(resolveActiveView(back)?.id).toBe(mandalart.id);
    expect(resolveActiveView(back, okr.id)?.id).toBe(okr.id);
    expect(resolveActiveView(back, 'missing')?.id).toBe(mandalart.id);
    expect(resolveActiveView([])).toBeUndefined();
  });

  it('makes the first view the default and rejects duplicates', () => {
    const first = addBoardView([], view(1));
    expect(first[0]!.is_default).toBe(true);
    expect(() => addBoardView(first, view(1))).toThrow(/already exists/);
    expect(() => setDefaultView(first, 'missing')).toThrow(/unknown view/);
  });

  it('registers the three formats and lists the others as not implemented', () => {
    const registry = createDefaultViewRegistry();
    expect(registry.implemented()).toEqual(['mandalart', 'task_list', 'mindmap']);
    expect(registry.catalog()).toEqual(
      ViewTypeSchema.options.map((viewType) => ({
        viewType,
        implemented: ['mandalart', 'task_list', 'mindmap'].includes(viewType),
      })),
    );
    expect(() => registry.register(mandalartProjector)).toThrow(/already registered/);
  });

  it('accepts a new view through the same interface', () => {
    const registry = createViewRegistry();
    registry.register({
      viewType: 'okr',
      parseConfig: () => ({}),
      project: (nodes) => nodes.map((node) => node.title),
    });
    const fixture = board(1, [1]);
    const projector = registry.get('okr')!;
    expect(projector.project(fixture.nodes, projector.parseConfig({}))).toHaveLength(3);
    expect(registry.has('mandalart')).toBe(false);
  });

  it('validates the mandalart view config', () => {
    const fixture = board(1, [0]);
    const config = mandalartProjector.parseConfig({ placements: { [fixture.subs[0]!.id]: 7 } });
    expect(mandalartProjector.project(fixture.nodes, config).areas[6]!.sub.goal).toBe(
      fixture.subs[0],
    );
    expect(mandalartProjector.parseConfig(null)).toEqual({});
    expect(() => mandalartProjector.parseConfig({ placements: { x: 1 } })).toThrow();
  });
});

describe('layout from stored cells', () => {
  it('turns cells rows into placements', () => {
    const fixture = board(2, [0, 0]);
    const [a, b] = fixture.subs as [(typeof fixture.subs)[0], (typeof fixture.subs)[0]];
    const config = placementsFromCells([
      { goal_node_id: fixture.core.id, position_index: 4 },
      { goal_node_id: a.id, position_index: 7 },
      { goal_node_id: b.id, position_index: 2 },
    ]);
    const projection = projectMandalart(fixture.nodes, config);
    expect(findMandalartCell(projection, 'sub', 7)?.goal).toBe(a);
    expect(findMandalartCell(projection, 'sub', 2)?.goal).toBe(b);
    expect(projection.core.goal).toBe(fixture.core);
  });
});
