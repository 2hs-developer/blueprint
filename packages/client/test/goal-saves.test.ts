import { describe, expect, it, vi } from 'vitest';
import {
  createGoalSaves,
  saveGoalProgress,
  shownProgress,
  toggleGoal,
  type Completable,
  type ToastAction,
} from '../src/goals/saves.js';

/** A server whose answers arrive when the test says so, and a screen. */
function setup() {
  const saves = createGoalSaves();
  const sent: string[] = [];
  const answers: { ok(): Promise<void>; fail(): Promise<void> }[] = [];
  const flush = () => new Promise<void>((done) => setTimeout(done));
  const write = (name: string) => () => {
    sent.push(name);
    return new Promise<void>((resolve, reject) => {
      answers.push({
        ok: () => (resolve(), flush()),
        fail: () => (reject(new Error('offline')), flush()),
      });
    });
  };
  const messages: string[] = [];
  let action: ToastAction | undefined;
  const reloads: (() => Promise<void>)[] = [];
  const reload = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        reloads.push(() => (resolve(), flush()));
      }),
  );
  saves.attach({
    reload,
    show(message, next) {
      messages.push(message);
      action = next;
    },
  });
  const api = {
    completeGoal: (item: Completable, clock: { today: string }) =>
      write(`complete ${item.goal_id} ${clock.today}`)(),
    uncompleteGoal: (item: Completable, clock: { today: string }) =>
      write(`uncomplete ${item.goal_id} ${clock.today}`)(),
  };
  const slide = (value: number, loaded = 0, undo = false) =>
    saveGoalProgress(saves, 'g', { value, loaded, undo }, write(`${value}`));
  const tap = (
    done: boolean,
    today = 'D1',
    screen = 'D1',
    kind: 'goal' | 'habit' = 'goal',
    read = 0,
  ) =>
    toggleGoal(saves, api, { kind, goal_id: 'g', cell_id: 'c', progress_pct: read }, done, {
      today,
      screen,
    });
  const shown = () => saves.getShown().get('g');
  return {
    saves,
    sent,
    answers,
    flush,
    write,
    messages,
    reload,
    reloads,
    slide,
    tap,
    shown,
    undo: () => action!.run(),
  };
}

describe('the order of saves of one goal', () => {
  it('completes after the value being saved and drops the one still waiting', async () => {
    const t = setup();
    void t.slide(50);
    const waiting = t.slide(70);
    t.tap(true);
    expect(t.sent).toEqual(['50']);
    expect(t.shown()).toMatchObject({ done: true, progress: 100 });
    await t.answers[0]!.ok();
    await t.answers[1]!.ok();
    expect(t.sent).toEqual(['50', 'complete g D1']);
    expect((await waiting).result.kind).toBe('dropped');
    expect(t.shown()).toMatchObject({ done: true, progress: 100 });
  });

  it('sends only the newest of the values that wait', async () => {
    const t = setup();
    void t.slide(10);
    void t.slide(20);
    void t.slide(30);
    await t.answers[0]!.ok();
    await t.answers[1]!.ok();
    expect(t.sent).toEqual(['10', '30']);
  });

  it('keeps a value set to 100 when the completion is then taken back', async () => {
    const t = setup();
    void t.slide(70);
    void t.slide(100);
    t.tap(false);
    await t.answers[0]!.ok();
    await t.answers[1]!.ok();
    await t.answers[2]!.ok();
    expect(t.sent).toEqual(['70', '100', 'uncomplete g D1']);
  });

  it('saves a setting after the progress before it', async () => {
    const t = setup();
    void t.slide(70);
    void t.saves.add('g', t.write('title'));
    expect(t.sent).toEqual(['70']);
    await t.answers[0]!.ok();
    expect(t.sent).toEqual(['70', 'title']);
  });

  it('does not make different goals wait for each other', () => {
    const t = setup();
    void t.slide(50);
    void t.saves.add('other', t.write('other'));
    expect(t.sent).toEqual(['50', 'other']);
  });

  it('offers the value saved before as undo, and undoes even when the screen is old', async () => {
    const t = setup();
    const first = t.slide(50, 20);
    await t.answers[0]!.ok();
    expect((await first).from).toBe(20);
    const second = t.slide(80, 20);
    await t.answers[1]!.ok();
    expect((await second).from).toBe(50);
    void t.slide(20, 20, true);
    expect(t.sent).toEqual(['50', '80', '20']);
  });

  it('shows the change until the screen was read again', async () => {
    const t = setup();
    void t.slide(50);
    await t.answers[0]!.ok();
    expect(t.shown()).toBeDefined();
    void t.slide(60);
    await t.reloads[0]!();
    expect(t.shown()?.progress).toBe(60);
    await t.answers[1]!.ok();
    await t.reloads[1]!();
    expect(t.shown()).toBeUndefined();
  });
});

describe('a failed save', () => {
  it('is forgotten at once: the next tap is sent, before the reload ends', async () => {
    const t = setup();
    t.tap(true);
    await t.answers[0]!.fail();
    expect(t.messages.at(-1)).toContain('저장하지 못했어요');
    expect(t.shown()).toBeUndefined();
    expect(t.reload).toHaveBeenCalledOnce();
    t.tap(true);
    expect(t.sent).toHaveLength(2);
    await t.answers[1]!.ok();
    expect(t.messages.at(-1)).toBe('완료했어요');
  });

  it('goes back to what was really saved', async () => {
    const t = setup();
    void t.slide(50);
    t.tap(true);
    await t.answers[0]!.ok();
    await t.answers[1]!.fail();
    expect(t.shown()).toMatchObject({ progress: 50, done: false });
  });

  it('drops the undo that waited for it, but not other changes', async () => {
    const t = setup();
    t.tap(true);
    void t.saves.add('g', t.write('title'));
    t.undo();
    await t.answers[0]!.fail();
    await t.answers[1]!.ok();
    expect(t.sent).toEqual(['complete g D1', 'title']);
    expect(t.shown()).toBeUndefined();
  });
});

describe('the day of a habit check', () => {
  it('undoes the day that was checked, also after midnight', async () => {
    const t = setup();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 31, 23, 59, 58) });
    t.tap(true, 'D1', 'D1', 'habit');
    await t.answers[0]!.ok();
    vi.setSystemTime(new Date(2027, 0, 1, 0, 0, 1));
    t.undo();
    vi.useRealTimers();
    expect(t.sent).toEqual(['complete g D1', 'uncomplete g D1']);
  });

  it('saves the day of the tap when the save has to wait past midnight', async () => {
    const t = setup();
    void t.saves.add('g', t.write('title'));
    t.tap(true, 'D1', 'D1', 'habit');
    await t.answers[0]!.ok();
    expect(t.sent.at(-1)).toBe('complete g D1');
  });

  it('takes back the check on screen, not one of the new day', () => {
    const t = setup();
    t.tap(false, 'D2', 'D1', 'habit');
    expect(t.sent).toEqual(['uncomplete g D1']);
  });

  it('takes back a check made after midnight on a screen from the day before', async () => {
    const t = setup();
    t.tap(true, 'D2', 'D1', 'habit');
    await t.answers[0]!.ok();
    t.tap(false, 'D2', 'D1', 'habit');
    expect(t.sent.at(-1)).toBe('uncomplete g D2');
  });
});

describe('the progress shown while a completion is taken back', () => {
  it('is the value before the completion, not 100', async () => {
    const t = setup();
    t.tap(true, 'D1', 'D1', 'goal', 30);
    await t.answers[0]!.ok();
    await t.reloads[0]!();
    expect(shownProgress(100, t.shown())).toBe(100);
    t.undo();
    expect(shownProgress(100, t.shown())).toBe(30);
  });

  it('is no number when only the history knows it', () => {
    const t = setup();
    t.tap(false, 'D1', 'D1', 'goal', 100);
    expect(shownProgress(100, t.shown())).toBe(0);
  });

  it('leaves the percentage of a habit alone', () => {
    const t = setup();
    t.tap(false, 'D1', 'D1', 'habit', 40);
    expect(shownProgress(40, t.shown())).toBe(40);
  });
});
