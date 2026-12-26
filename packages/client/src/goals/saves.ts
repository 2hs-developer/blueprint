import type { GoalNode } from '@blueprint/shared-types';
import { previewProgress } from '../boards/model.js';
import { COPY } from '../copy.js';
import type { TodayApi } from '../today/api.js';
import type { HomePick } from '../today/model.js';

/** What the screen shows for a goal while its saves are on their way. */
export interface GoalShown {
  done?: boolean;
  /** Unknown (undefined) after a completion was taken back, until the reload. */
  progress?: number;
  /** The local date a habit was checked for. */
  day?: string;
}

export interface ToastAction {
  label: string;
  run(): void;
  /** The goal it is about: the keyboard goes there after a press. */
  goalId?: string;
}

/** The screen in front: it is read again after saves and shows the messages. */
export interface SavesPage {
  reload(): Promise<void>;
  show(message: string, action?: ToastAction): void;
}

export interface SaveOptions {
  shows?: GoalShown;
  /** Sets the progress outright: progress values still waiting are dropped. */
  replaces?: boolean;
  /** A value that a later one may replace while it waits. */
  replaceable?: boolean;
  /** Takes the save before it back: nothing to do when that one failed. */
  needsPrevious?: boolean;
}

export type SaveResult =
  | {
      kind: 'saved';
      /** No newer save of this goal is waiting, so its outcome may be told. */
      last: boolean;
      /** The screen has the new data (at once when a newer save will read it). */
      reloaded: Promise<void>;
    }
  | { kind: 'failed'; error: unknown }
  | { kind: 'dropped' };

interface Job extends SaveOptions {
  run(): Promise<unknown>;
  settle(result: SaveResult): void;
}

interface Line {
  running: boolean;
  waiting: Job[];
  /** Counts the changes, so a reload knows whether it is still the last one. */
  changes: number;
  /** What the saves that succeeded since the last reload left behind. */
  saved: GoalShown | null;
}

/**
 * Every change of a goal goes through one line per goal, in the order it was
 * made: slider, typed value, completion, undo and the settings in the sheet.
 * Different goals do not wait for each other.
 */
export function createGoalSaves() {
  const lines = new Map<string, Line>();
  const listeners = new Set<() => void>();
  let shown: ReadonlyMap<string, GoalShown> = new Map();
  let page: SavesPage | null = null;

  function setShown(goalId: string, next: GoalShown | null) {
    const copy = new Map(shown);
    if (next) copy.set(goalId, next);
    else copy.delete(goalId);
    shown = copy;
    listeners.forEach((listener) => listener());
  }

  /** Reads the screen again, then lets go of what was shown meanwhile. */
  async function refresh(goalId: string, line: Line) {
    const { changes } = line;
    await page?.reload();
    // A newer change keeps its own state on screen.
    if (line.changes !== changes) return;
    lines.delete(goalId);
    setShown(goalId, null);
  }

  /** After a failure, the save that would have taken it back has nothing to do. */
  function dropDependents(line: Line) {
    for (;;) {
      const next = line.waiting.findIndex((item) => item.shows);
      if (!line.waiting[next]?.needsPrevious) return;
      line.waiting.splice(next, 1)[0]!.settle({ kind: 'dropped' });
    }
  }

  async function work(goalId: string, line: Line) {
    line.running = true;
    for (let job = line.waiting.shift(); job; job = line.waiting.shift()) {
      try {
        await job.run();
        if (job.shows) line.saved = job.shows;
        const last = line.waiting.length === 0;
        if (last) line.running = false;
        job.settle({
          kind: 'saved',
          last,
          reloaded: last ? refresh(goalId, line) : Promise.resolve(),
        });
        if (last) return;
      } catch (error) {
        if (job.shows) dropDependents(line);
        // The failed change is forgotten at once, not after the reload: the
        // next tap starts from what is really saved.
        setShown(goalId, line.waiting.filter((item) => item.shows).at(-1)?.shows ?? line.saved);
        const last = line.waiting.length === 0;
        if (last) {
          line.running = false;
          void refresh(goalId, line);
        }
        job.settle({ kind: 'failed', error });
        if (last) return;
      }
    }
  }

  return {
    add(goalId: string, run: () => Promise<unknown>, options: SaveOptions = {}) {
      return new Promise<SaveResult>((settle) => {
        const line = lines.get(goalId) ?? { running: false, waiting: [], changes: 0, saved: null };
        lines.set(goalId, line);
        line.changes += 1;
        while (options.replaces && line.waiting.at(-1)?.replaceable) {
          line.waiting.pop()!.settle({ kind: 'dropped' });
        }
        line.waiting.push({ ...options, run, settle });
        if (options.shows) setShown(goalId, options.shows);
        if (!line.running) void work(goalId, line);
      });
    },

    /**
     * The progress saved last, for a job that is about to run; `loaded` is
     * what the screen read. Undefined when only the server knows.
     */
    savedProgress(goalId: string, loaded: number): number | undefined {
      const saved = lines.get(goalId)?.saved;
      return saved ? saved.progress : loaded;
    },

    getShown: () => shown,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** Makes a screen the one in front; returns how to take it away. */
    attach(next: SavesPage) {
      page = next;
      return () => {
        if (page === next) page = null;
      };
    },
    tell(message: string, action?: ToastAction) {
      page?.show(message, action);
    },
  };
}

export type GoalSaves = ReturnType<typeof createGoalSaves>;

/** One for the whole app, so the order holds across screens too. */
export const goalSaves = createGoalSaves();

export type Completable = Pick<HomePick, 'kind' | 'goal_id' | 'cell_id'> & {
  /** What the screen read, to go back to when a completion is taken back. */
  progress_pct?: number;
};

/**
 * The progress to show for a goal, given what the screen read. A completion
 * taken back whose earlier value only the server knows counts as 0 until the
 * reload: better no number than a wrong one.
 */
export function shownProgress(read: number, shown: GoalShown | undefined): number {
  if (!shown || shown.day !== undefined) return read;
  if (shown.progress !== undefined) return shown.progress;
  return shown.done === false && read >= 100 ? 0 : read;
}

/** A goal with its changes that are still being saved. */
export function withShown(goal: GoalNode, shown: GoalShown | undefined): GoalNode {
  const progress_pct = shownProgress(goal.progress_pct, shown);
  if (progress_pct === goal.progress_pct) return goal;
  const next = previewProgress(
    goal,
    progress_pct === 0 ? { progress_pct, status: 'todo' } : { progress_pct },
  );
  return { ...goal, progress_pct: next.progress_pct, status: next.status };
}

/**
 * One tap completes (or takes back) a goal or a day's check of a habit. The
 * screen changes at once; the save follows, and is undone on screen when it
 * fails. A check belongs to the day of the tap, however late it is saved or
 * taken back.
 */
export function toggleGoal(
  saves: GoalSaves,
  api: Pick<TodayApi, 'completeGoal' | 'uncompleteGoal'>,
  item: Completable,
  done: boolean,
  days: {
    /** The local date at the moment of the tap. */
    today: string;
    /** The date the screen was read for: the check it shows is of that day. */
    screen: string;
  },
): void {
  const habit = item.kind === 'habit';
  const now = saves.getShown().get(item.goal_id);
  const before = now?.progress ?? (now ? undefined : item.progress_pct);
  /** Known only when this tap completed it: older completions are in the history. */
  const earlier = done && before !== undefined && before < 100 ? before : undefined;
  const change = (target: boolean, day: string, message: string, undo: boolean) => {
    void saves
      .add(
        item.goal_id,
        () =>
          target
            ? api.completeGoal(item, { today: day })
            : api.uncompleteGoal(item, { today: day }),
        {
          shows: habit ? { done: target, day } : { done: target, progress: target ? 100 : earlier },
          // Taking back needs the completion before it, so it drops nothing.
          ...(target ? { replaces: true } : { needsPrevious: true }),
        },
      )
      .then((result) => {
        if (result.kind === 'failed') saves.tell(COPY.toast.saveFailed);
      });
    saves.tell(
      message,
      undo
        ? {
            label: COPY.common.undo,
            run: () => change(!target, day, COPY.toast.undone, false),
            goalId: item.goal_id,
          }
        : undefined,
    );
  };
  if (done) change(true, days.today, habit ? COPY.toast.habitDone : COPY.toast.completed, true);
  else {
    const checkedOn = saves.getShown().get(item.goal_id)?.day ?? days.screen;
    change(
      false,
      habit ? checkedOn : days.today,
      habit ? COPY.toast.habitUndone : COPY.toast.uncompleted,
      false,
    );
  }
}

/**
 * Saves a progress value set by hand. Resolves with the value it replaced
 * when that can be offered for undo, else null.
 */
export async function saveGoalProgress(
  saves: GoalSaves,
  goalId: string,
  change: {
    value: number;
    /** What the screen read. */
    loaded: number;
    /** Takes an earlier change back. */
    undo?: boolean;
  },
  write: () => Promise<unknown>,
): Promise<{ result: SaveResult; from: number | null }> {
  let from: number | undefined;
  const result = await saves.add(
    goalId,
    async () => {
      from = saves.savedProgress(goalId, change.loaded);
      if (change.undo || from !== change.value) await write();
    },
    {
      shows: { progress: change.value, done: change.value >= 100 },
      replaces: true,
      replaceable: true,
    },
  );
  return { result, from: from === undefined || from === change.value ? null : from };
}
