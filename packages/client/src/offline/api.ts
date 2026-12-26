import { applyProgressInput, clampPct } from '@blueprint/core';
import {
  GoalNodeSchema,
  IdSchema,
  type GoalNode,
  type GoalStatus,
  type ProgressLog,
} from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, toAppError } from '../account/errors.js';
import { newChangeId } from '../change-id.js';
import type {
  BoardDetail,
  BoardsApi,
  BoardSummary,
  ClientSource,
  ProgressChangeInput,
} from '../boards/api.js';
import type { HabitsApi } from '../boards/habits.js';
import { findProgressBeforeDone, progressBeforeDone } from '../goals/history.js';
import { startOfLocalDay, weekOfPlan, type TodayApi } from '../today/api.js';
import {
  PROGRESS_STEP,
  buildHomeModel,
  type HomeHabits,
  type HomeModel,
  type HomePick,
  type RecentChange,
  type TodayClock,
} from '../today/model.js';
import {
  applyChange,
  decideProgress,
  parseQueue,
  parseSavedBoards,
  parseSavedPlan,
  type ChangeQueue,
  type HabitQueueChange,
  type ProgressQueueChange,
  type QueuedChange,
  type RefusalReason,
  type ReplayDecision,
  type SavedPlan,
  type SendAttempt,
  type SyncNotice,
} from './changes.js';
import type { OfflineStatus } from './status.js';
import {
  OFFLINE_MAX_CHARS,
  clearOfflineData,
  createUserStore,
  defaultLock,
  planRecord,
  type OfflineLock,
  type OfflineStorage,
  type UserStore,
} from './storage.js';

/** Waiting changes plus unanswered notices kept on a device. */
export const OFFLINE_QUEUE_LIMIT = 200;
/** After this many unexplained server errors a change stops blocking the rest. */
export const MAX_SERVER_FAILURES = 5;

const QUEUE = 'queue';
const BOARDS = 'boards';
/** Re-reads when changes were saved while a read was under way. */
const MAX_READS = 3;
/** Sends of one change in a row while the goal keeps changing elsewhere. */
const MAX_SENDS = 3;

export interface OfflineApiOptions {
  client: SupabaseClient;
  boards: BoardsApi;
  habits: HabitsApi;
  today: TodayApi;
  storage: OfflineStorage;
  source: ClientSource;
  /** Web: `(name, task) => navigator.locks.request(name, task)`. */
  lock?: OfflineLock;
  now?: () => Date;
  /** How long a read waits before the saved copy is shown. */
  readTimeoutMs?: number;
  writeTimeoutMs?: number;
  maxChars?: number;
}

/** A read and where it came from. `saved_at` is null for fresh server data. */
export interface OfflineRead<T> {
  data: T;
  saved_at: string | null;
}

export interface PlanRead {
  /** For the board screen (S-03) and the goal sheet (S-04). */
  detail: BoardDetail;
  /** For the home (S-01). */
  home: HomeModel;
  /** This week's habit rules and checks. */
  habits: HomeHabits;
  /** Today's changes and each goal's last one before today (see `OpenedHome`). */
  logs: ProgressLog[];
  /**
   * How often each repeating goal was done since it began, changes that wait
   * included. Only with `readPlan(..., { counts: true })`, and left out when
   * they could not be read: then say nothing about it.
   */
  check_counts?: ReadonlyMap<string, number>;
}

/**
 * What became of a change when the call returned.
 *   saved       the server has it
 *   waiting     kept on this device; it is sent when the connection returns
 *   kept_other  a newer value from another device was kept (see `notices`)
 *   refused     the server will not take it (see `notices`)
 */
export type ChangeResult = 'saved' | 'waiting' | 'kept_other' | 'refused';

type NewChange =
  | Omit<ProgressQueueChange, 'id' | 'made_at' | 'attempt' | 'failures'>
  | Omit<HabitQueueChange, 'id' | 'made_at' | 'attempt' | 'failures'>;

type Outcome =
  | { kind: 'saved'; replaced_pct: number | null }
  | { kind: 'kept_other'; other_pct: number }
  | { kind: 'refused'; reason: RefusalReason }
  /** Another tab or an undo took the change out of the queue. */
  | { kind: 'withdrawn' };

interface Session {
  userId: string;
  store: UserStore;
}

// In every browser and in React Native; this package builds without their types.
declare const setTimeout: (callback: () => void, ms: number) => unknown;
declare const clearTimeout: (timer: unknown) => void;

/** No answer in time counts as offline. The request itself may still arrive. */
function withTimeout<T>(task: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new AppError('offline')), ms);
    task.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

function statusOf(pct: number): GoalStatus {
  if (pct >= 100) return 'done';
  return pct > 0 ? 'in_progress' : 'todo';
}

/**
 * Plans without a connection (issue #9, REQ-26), shared by web and mobile.
 *
 * Reads ask the server and save what it said; without a connection they
 * return that saved copy. Completing, progress, undo and habit checks are
 * first written to a queue on the device and then sent in order, online and
 * offline alike, so closing the app never loses one. Everything else needs a
 * connection (`requireOnline`).
 *
 * The database stays the single source (D-03): this holds a copy for the
 * signed-in user only, and `wipe` removes it.
 */
export function createOfflineApi(options: OfflineApiOptions) {
  const { client, boards, habits, today, storage, source } = options;
  const lock = options.lock ?? defaultLock(storage);
  const now = options.now ?? (() => new Date());
  const readTimeoutMs = options.readTimeoutMs ?? 8_000;
  const writeTimeoutMs = options.writeTimeoutMs ?? 15_000;
  const maxChars = options.maxChars ?? OFFLINE_MAX_CHARS;

  let session: Session | null = null;
  /** What the device reports, and whether the last request got an answer. */
  let connected = true;
  let answered = true;
  /** Counts changes taken out of the queue, to spot reads that began before. */
  let settled = 0;
  let running: Promise<void> | null = null;
  let runAgain = false;
  /**
   * Own saves per goal since it was last read, one after the other: a screen
   * that has not re-read yet still shows one of the values in `from`.
   */
  const ownSaves = new Map<string, { from: Set<number>; to: number }>();
  const listeners = new Set<(status: OfflineStatus) => void>();
  let status: OfflineStatus = initialStatus();

  function initialStatus(): OfflineStatus {
    return {
      online: connected && answered,
      showing_saved_from: null,
      waiting: 0,
      sync: 'idle',
      sync_error: null,
      notices: [],
      data_version: 0,
    };
  }

  function update(values: Partial<OfflineStatus>): void {
    status = { ...status, ...values, online: connected && answered };
    for (const listener of listeners) listener(status);
  }

  const dataChanged = () => ({ data_version: status.data_version + 1 });

  function current(): Session {
    if (!session) throw new AppError('session_expired');
    return session;
  }

  const locked = <T>(task: () => Promise<T>) => lock('blueprint.offline.data', task);

  // --- Queue ------------------------------------------------------------------

  async function readQueue(at: Session): Promise<ChangeQueue> {
    const result = await at.store.read(QUEUE, (data) => parseQueue(data, newChangeId));
    if (result.state === 'ok') return result.record.data;
    return {
      changes: [],
      notices: result.state === 'damaged' ? [{ id: newChangeId(), kind: 'damaged' }] : [],
    };
  }

  /**
   * Changes the stored queue. `edit` returns null to leave it as it is. After
   * a logout nothing is written, even by work that began before it.
   */
  function editQueue(
    at: Session,
    edit: (queue: ChangeQueue) => ChangeQueue | null | Promise<ChangeQueue | null>,
  ): Promise<ChangeQueue> {
    return locked(async () => {
      if (session !== at) throw new AppError('session_expired');
      const queue = await readQueue(at);
      const next = await edit(queue);
      if (next) await at.store.writeDurable(QUEUE, next, now().toISOString());
      return next ?? queue;
    });
  }

  const counts = (queue: ChangeQueue) => ({
    waiting: queue.changes.length,
    notices: queue.notices,
  });

  // --- Reading ----------------------------------------------------------------

  const readSavedPlan = (at: Session, boardId: string) =>
    at.store.readCache(planRecord(boardId), (data) => parseSavedPlan(data, at.userId, boardId));

  async function withWaiting(at: Session, plan: SavedPlan, boardId: string): Promise<SavedPlan> {
    const queue = await readQueue(at).catch((): ChangeQueue => ({ changes: [], notices: [] }));
    return queue.changes
      .filter((change) => change.board_id === boardId)
      .reduce((shown, change) => applyChange(shown, change, source), plan);
  }

  /**
   * Asks the server; `save` stores the answer. Returns null when there is no
   * connection. Any other error is the caller's to show.
   */
  async function fetchFresh<T>(
    at: Session,
    load: () => Promise<T>,
    save: (value: T) => Promise<void>,
  ): Promise<{ value: T } | null> {
    if (!connected) return null;
    for (let reads = 1; ; reads += 1) {
      const settledBefore = settled;
      let value: T;
      try {
        // Without a login the server answers, but as if there were no plans:
        // that must not take the place of what is saved here.
        await assertSameUser(at);
        value = await withTimeout(load(), readTimeoutMs);
        await assertSameUser(at);
      } catch (error) {
        const failure = toAppError(error);
        if (failure.code !== 'offline') throw failure;
        answered = false;
        return null;
      }
      const stale = await locked(async () => {
        if (session !== at) throw new AppError('session_expired');
        // A change was saved meanwhile; this answer may be from before it.
        if (settled !== settledBefore) return true;
        await save(value);
        return false;
      });
      if (stale && reads < MAX_READS) continue;
      const wasCutOff = !answered;
      answered = true;
      update({ showing_saved_from: null });
      if (wasCutOff && status.waiting > 0) void sync();
      return { value };
    }
  }

  const nothingSaved = () =>
    new AppError(
      'offline',
      '이 기기에 저장된 계획이 아직 없어요. 인터넷에 연결하고 다시 시도해 주세요.',
    );

  async function listBoards(): Promise<OfflineRead<BoardSummary[]>> {
    const at = current();
    const fresh = await fetchFresh(
      at,
      () => boards.listBoards(),
      async (list) => {
        if (list.some((item) => item.board.user_id !== at.userId)) {
          throw new AppError('session_expired');
        }
        await at.store.keepPlans(new Set(list.map((item) => item.board.id)));
        await at.store.writeCache(BOARDS, list, now().toISOString());
      },
    );
    if (fresh) return { data: await withWaitingTotals(at, fresh.value), saved_at: null };
    const saved = await at.store.readCache(BOARDS, (data) => parseSavedBoards(data, at.userId));
    if (session !== at) throw new AppError('session_expired');
    update({ showing_saved_from: saved?.saved_at ?? null });
    if (!saved) throw nothingSaved();
    return { data: await withWaitingTotals(at, saved.data), saved_at: saved.saved_at };
  }

  /** Board totals including changes that are still waiting. */
  async function withWaitingTotals(at: Session, list: BoardSummary[]): Promise<BoardSummary[]> {
    const queue = await readQueue(at).catch(() => null);
    const changed = new Set(queue?.changes.map((item) => item.board_id));
    return Promise.all(
      list.map(async (item) => {
        const saved = changed.has(item.board.id) ? await readSavedPlan(at, item.board.id) : null;
        if (!saved) return item;
        const plan = await withWaiting(at, saved.data, item.board.id);
        const core = plan.detail.goals.find((goal) => goal.level === 'core');
        return { ...item, achievement_pct: core?.progress_pct ?? item.achievement_pct };
      }),
    );
  }

  /** Everything the home, the board and the goal sheet show. Null: no such board. */
  async function readPlan(
    boardId: string,
    clock: TodayClock,
    limit?: number,
    /**
     * `saved_only`: the list of boards got no answer either, so do not wait again.
     * `counts`: also `check_counts`, one more request, for the Plan tab.
     */
    options: { saved_only?: boolean; counts?: boolean } = {},
  ): Promise<OfflineRead<PlanRead> | null> {
    if (!IdSchema.safeParse(boardId).success) return null;
    const at = current();
    const dayStart = startOfLocalDay(clock);
    const load = async (): Promise<SavedPlan | null> => {
      const [detail, todayLogs, lastLogs, week, counts] = await Promise.all([
        boards.getBoard(boardId),
        today.listTodayLogs(boardId, dayStart),
        today.listLastLogs(boardId, dayStart),
        habits.listWeek(boardId, clock.today),
        // The plan is worth showing without them.
        options.counts ? habits.listCheckCounts(boardId).catch(() => null) : null,
      ]);
      if (!detail) return null;
      const { rules, checks } = await weekOfPlan(habits, week, detail.board, clock);
      return {
        detail,
        logs: [...todayLogs, ...lastLogs],
        rules,
        checks,
        ...(counts ? { check_counts: Object.fromEntries(counts) } : {}),
      };
    };
    const fresh = options.saved_only
      ? null
      : await fetchFresh(at, load, async (plan) => {
          if (!plan) return at.store.removeCache(planRecord(boardId));
          if (plan.detail.board.user_id !== at.userId) throw new AppError('session_expired');
          await at.store.writeCache(planRecord(boardId), plan, now().toISOString());
          // The screen gets the server's values now, own saves included.
          for (const goal of plan.detail.goals) ownSaves.delete(goal.id);
        });
    let plan: SavedPlan;
    let saved_at: string | null = null;
    if (fresh) {
      if (!fresh.value) return null;
      plan = fresh.value;
    } else {
      const saved = await readSavedPlan(at, boardId);
      if (session !== at) throw new AppError('session_expired');
      update({ showing_saved_from: saved?.saved_at ?? null });
      if (!saved) throw nothingSaved();
      plan = saved.data;
      saved_at = saved.saved_at;
    }
    const shown = await withWaiting(at, plan, boardId);
    const week = { rules: shown.rules, checks: shown.checks };
    return {
      data: {
        detail: shown.detail,
        home: buildHomeModel(shown.detail, shown.logs, clock, limit, week),
        habits: week,
        logs: shown.logs,
        ...(shown.check_counts
          ? { check_counts: new Map(Object.entries(shown.check_counts)) }
          : {}),
      },
      saved_at,
    };
  }

  // --- Sending ----------------------------------------------------------------

  /** Throws unless the login still belongs to the user of this queue. */
  async function assertSameUser(at: Session): Promise<void> {
    const { data, error } = await withTimeout(client.auth.getSession(), readTimeoutMs);
    if (error) throw toAppError(error);
    if (session !== at || data.session?.user.id !== at.userId) {
      throw new AppError('session_expired');
    }
  }

  async function readGoal(goalId: string): Promise<GoalNode | null> {
    const { data, error } = await client
      .from('goal_nodes')
      .select('*')
      .eq('id', goalId)
      .maybeSingle();
    if (error) throw toAppError(error);
    return data ? GoalNodeSchema.parse(data) : null;
  }

  /** Looks at the goal on the server. Null: there is no such goal. */
  async function decide(change: ProgressQueueChange): Promise<ReplayDecision | null> {
    const [goal, logs] = await withTimeout(
      Promise.all([readGoal(change.goal_id), boards.listLogs(change.goal_id)]),
      readTimeoutMs,
    );
    return goal && decideProgress(change, goal, logs);
  }

  function send(change: QueuedChange, attempt: SendAttempt): Promise<unknown> {
    const options = { changeId: change.id };
    if (change.kind === 'habit') {
      return change.checked
        ? habits.check(change.goal_id, change.date, options)
        : habits.uncheck(change.goal_id, change.date, options);
    }
    const progress = {
      progress_pct: change.target_pct,
      status: change.target_status,
      ...(change.note === null ? {} : { note: change.note }),
    };
    const expected = {
      ...options,
      undo: change.is_undo,
      expectedPct: attempt.expected_pct ?? undefined,
    };
    return change.cell_id === null
      ? boards.saveItemProgress(change.goal_id, progress, expected)
      : boards.saveProgress(change.cell_id, progress, expected);
  }

  /**
   * Brings one change to the server. The server applies a change id once and
   * only on the progress the decision was made on, so:
   *   - a change that was sent before is sent again as it was, without looking:
   *     either the server has it and says so, or it is applied now;
   *   - `progress_changed` means it was not applied and something else was, so
   *     look and decide again.
   * Throws when it should be tried again later.
   */
  async function deliver(
    at: Session,
    change: QueuedChange,
    /** Stores the attempt; false when the change is no longer in the queue. */
    saveAttempt: (attempt: SendAttempt) => Promise<boolean>,
  ): Promise<Outcome> {
    await assertSameUser(at);
    let attempt = change.attempt;
    for (let sends = 1; ; sends += 1) {
      if (!attempt) {
        // A check is a yes or no for one date: there is nothing to compare.
        const decision: ReplayDecision | null =
          change.kind === 'habit'
            ? { action: 'send', attempt: { expected_pct: null, replaces_pct: null } }
            : await decide(change);
        // Another account's login also sees no goal; that is not a deleted one.
        await assertSameUser(at);
        if (!decision) return { kind: 'refused', reason: 'goal_gone' };
        if (decision.action === 'already_saved') return { kind: 'saved', replaced_pct: null };
        if (decision.action === 'keep_other') {
          return { kind: 'kept_other', other_pct: decision.other_pct };
        }
        attempt = decision.attempt;
        if (!(await saveAttempt(attempt))) return { kind: 'withdrawn' };
        await assertSameUser(at);
      }
      try {
        await withTimeout(send(change, attempt), writeTimeoutMs);
        return { kind: 'saved', replaced_pct: attempt.replaces_pct };
      } catch (error) {
        const { code } = toAppError(error);
        if (code === 'progress_changed' && sends < MAX_SENDS) {
          attempt = null;
          continue;
        }
        if (code !== 'not_found' && code !== 'invalid_input') throw error;
        await assertSameUser(at);
        return { kind: 'refused', reason: code === 'not_found' ? 'goal_gone' : 'goal_changed' };
      }
    }
  }

  function noticeOf(change: QueuedChange, outcome: Outcome): SyncNotice | null {
    const id = newChangeId();
    if (outcome.kind === 'refused') return { id, kind: 'refused', change, reason: outcome.reason };
    if (change.kind !== 'progress') return null;
    if (outcome.kind === 'kept_other') {
      return { id, kind: 'kept_other', change, other_pct: outcome.other_pct };
    }
    return outcome.kind === 'saved' && outcome.replaced_pct !== null
      ? { id, kind: 'replaced_other', change, other_pct: outcome.replaced_pct }
      : null;
  }

  /** Takes a finished change out of the queue and into the saved plan. */
  async function settle(at: Session, change: QueuedChange, outcome: Outcome): Promise<void> {
    const queue = await editQueue(at, async (stored) => {
      // Before anyone can see that it left the queue.
      settled += 1;
      if (!stored.changes.some((item) => item.id === change.id)) return null;
      if (outcome.kind === 'saved') {
        rememberOwn(change);
        // First the plan, then the queue: applying a change twice is harmless.
        const saved = await readSavedPlan(at, change.board_id);
        if (saved) {
          await at.store.writeCache(
            planRecord(change.board_id),
            applyChange(saved.data, change, source),
            saved.saved_at,
          );
        }
      }
      const notice = noticeOf(change, outcome);
      return {
        changes: stored.changes.filter((item) => item.id !== change.id),
        notices: notice ? [...stored.notices, notice] : stored.notices,
      };
    });
    update({ ...counts(queue), ...dataChanged() });
  }

  function rememberOwn(change: QueuedChange): void {
    if (change.kind !== 'progress') return;
    const own = ownSaves.get(change.goal_id);
    // Not from where the last one ended: the screen has read the goal since.
    const from = own?.to === change.base_pct ? own.from : new Set<number>();
    ownSaves.set(change.goal_id, { from: from.add(change.base_pct), to: change.target_pct });
  }

  /** Sends the queue in order. Returns why it stopped, or null when it is empty. */
  async function drain(at: Session): Promise<AppError | null> {
    let change: QueuedChange | undefined;
    try {
      for (;;) {
        if (session !== at) return null;
        change = (await readQueue(at)).changes[0];
        if (!change) return null;
        const { id } = change;
        const outcome = await deliver(at, change, async (attempt) => {
          const queue = await editQueue(at, (stored) =>
            stored.changes.some((item) => item.id === id)
              ? {
                  ...stored,
                  changes: stored.changes.map((item) =>
                    item.id === id ? { ...item, attempt } : item,
                  ),
                }
              : null,
          );
          return queue.changes.some((item) => item.id === id);
        });
        answered = true;
        if (outcome.kind !== 'withdrawn') await settle(at, change, outcome);
      }
    } catch (error) {
      const failure = toAppError(error);
      if (failure.code === 'offline') answered = false;
      if (failure.code === 'unknown' && change && session === at) {
        await countFailure(at, change).catch(() => undefined);
      }
      return failure;
    }
  }

  /** A change the server keeps failing on is set aside, not thrown away. */
  async function countFailure(at: Session, change: QueuedChange): Promise<void> {
    const failures = change.failures + 1;
    if (failures >= MAX_SERVER_FAILURES) {
      await settle(at, change, { kind: 'refused', reason: 'server_error' });
      runAgain = true;
      return;
    }
    await editQueue(at, (stored) => ({
      ...stored,
      changes: stored.changes.map((item) => (item.id === change.id ? { ...item, failures } : item)),
    }));
  }

  /**
   * Sends waiting changes. Runs by itself on `open`, when the connection
   * returns and after each change; also call it when the app comes to the
   * front and from a "다시 시도" button. Never rejects: see the status.
   */
  function sync(): Promise<void> {
    if (running) {
      runAgain = true;
      return running;
    }
    const run = async (): Promise<void> => {
      // Lets `running` be set before the first early exit below.
      await Promise.resolve();
      do {
        runAgain = false;
        const at = session;
        if (!at || !connected) break;
        let failure: AppError | null;
        try {
          const queue = await readQueue(at);
          if (queue.changes.length === 0) {
            // Another tab has sent what this one still counts.
            if (session === at && status.waiting > 0) {
              update({ ...counts(queue), sync: 'done', sync_error: null });
            }
            continue;
          }
          update({ sync: 'syncing', sync_error: null });
          failure = await lock('blueprint.offline.sync', () => drain(at));
          if (session === at) update(counts(await readQueue(at)));
        } catch (error) {
          failure = toAppError(error);
        }
        if (session !== at) continue;
        update(
          failure
            ? { sync: 'failed', sync_error: failure.message }
            : { sync: 'done', sync_error: null },
        );
      } while (runAgain);
      running = null;
    };
    running = run();
    return running;
  }

  // --- Making changes ---------------------------------------------------------

  async function change(input: NewChange): Promise<ChangeResult> {
    const at = current();
    const id = newChangeId();
    let withdrawn = false;
    const next: QueuedChange = {
      ...input,
      id,
      made_at: now().toISOString(),
      attempt: null,
      failures: 0,
    };
    try {
      const queue = await editQueue(at, (stored) => {
        const earlier = stored.changes.filter((item) => item.goal_id === input.goal_id).at(-1);
        if (earlier && cancels(next, earlier)) {
          withdrawn = true;
          return { ...stored, changes: stored.changes.filter((item) => item !== earlier) };
        }
        if (stored.changes.length + stored.notices.length >= OFFLINE_QUEUE_LIMIT) {
          throw new AppError(
            'limit_reached',
            '아직 저장하지 못한 변경이 너무 많아요. 인터넷에 연결해서 저장한 뒤에 다시 시도해 주세요.',
          );
        }
        return { ...stored, changes: [...stored.changes, onOwn(next, earlier)] };
      });
      update({ ...counts(queue), ...dataChanged() });
    } catch (error) {
      if (error instanceof AppError && error.code !== 'unknown') throw error;
      return sendWithoutQueue(at, onOwn(next), toAppError(error));
    }
    if (withdrawn) return 'saved';
    await sync();
    const queue = session === at ? await readQueue(at) : null;
    if (!queue) return 'waiting';
    if (queue.changes.some((item) => item.id === id)) return 'waiting';
    const notice = queue.notices.find((item) => item.kind !== 'damaged' && item.change.id === id);
    return notice?.kind === 'kept_other' || notice?.kind === 'refused' ? notice.kind : 'saved';
  }

  /** Own changes, waiting or not read by the screen yet, are not someone else's. */
  function onOwn(next: QueuedChange, earlier?: QueuedChange): QueuedChange {
    if (next.kind !== 'progress') return next;
    if (earlier?.kind === 'progress') return { ...next, base_pct: earlier.target_pct };
    return next.is_undo ? next : { ...next, base_pct: seenPct(next.goal_id, next.base_pct) };
  }

  /** Taking back a change that was never sent: neither needs to be sent. */
  function cancels(next: QueuedChange, earlier: QueuedChange): boolean {
    if (earlier.attempt !== null) return false;
    if (next.kind === 'habit') {
      return (
        earlier.kind === 'habit' && earlier.date === next.date && earlier.checked !== next.checked
      );
    }
    return (
      next.is_undo &&
      earlier.kind === 'progress' &&
      !earlier.is_undo &&
      earlier.note === null &&
      earlier.base_pct === next.target_pct &&
      earlier.target_pct === next.base_pct
    );
  }

  /**
   * The device cannot store the change. With a connection and nothing waiting
   * it goes straight to the server; otherwise the person is told.
   */
  async function sendWithoutQueue(
    at: Session,
    next: QueuedChange,
    storageError: AppError,
  ): Promise<ChangeResult> {
    if (!connected || status.waiting > 0) throw storageError;
    const outcome = await deliver(at, next, async () => true);
    settled += 1;
    if (outcome.kind === 'saved') rememberOwn(next);
    const notice = noticeOf(next, outcome);
    update({ notices: notice ? [...status.notices, notice] : status.notices, ...dataChanged() });
    return outcome.kind === 'withdrawn' ? 'saved' : outcome.kind;
  }

  /** What the person saw, corrected for an own save the screen has not read yet. */
  function seenPct(goalId: string, shownPct: number): number {
    const own = ownSaves.get(goalId);
    return own?.from.has(shownPct) ? own.to : shownPct;
  }

  async function changeProgress(
    boardId: string,
    goal: { goal_id: string; cell_id: string | null; title: string; progress_pct: number },
    target: { pct: number; status: GoalStatus; note?: string | null; undo?: boolean },
  ): Promise<ChangeResult> {
    return change({
      kind: 'progress',
      board_id: boardId,
      goal_id: goal.goal_id,
      cell_id: goal.cell_id,
      title: goal.title,
      base_pct: goal.progress_pct,
      target_pct: target.pct,
      target_status: target.status,
      note: target.note ?? null,
      is_undo: target.undo ?? false,
    });
  }

  /**
   * The progress a goal had before it was completed: from the whole history on
   * the server, else from the saved one, which holds only today's changes and
   * the last one before. Null when that does not say.
   */
  async function findBeforeDone(at: Session, boardId: string, goalId: string) {
    const waiting = (await readQueue(at).catch(() => null))?.changes ?? [];
    const own = waiting
      .flatMap((item) =>
        item.kind === 'progress' && item.goal_id === goalId
          ? [{ previous_pct: item.base_pct, new_pct: item.target_pct, is_undo: item.is_undo }]
          : [],
      )
      .reverse();
    const askServer = async (): Promise<number | null> => {
      try {
        // Without a login the server answers with an empty history.
        await assertSameUser(at);
        const logs = await withTimeout(boards.listLogs(goalId), readTimeoutMs);
        await assertSameUser(at);
        return progressBeforeDone([...own, ...logs]);
      } catch (error) {
        const { code } = toAppError(error);
        if (code === 'offline') answered = false;
        else if (code !== 'session_expired') throw error;
        update({});
        return null;
      }
    };
    const asked = connected && answered;
    if (asked) {
      const pct = await askServer();
      if (pct !== null) return pct;
    }
    const saved = (await readSavedPlan(at, boardId))?.data.logs
      .filter((log) => log.goal_node_id === goalId)
      .sort((a, b) => Date.parse(b.logged_at) - Date.parse(a.logged_at));
    const pct = findProgressBeforeDone([...own, ...(saved ?? [])]);
    // The connection may be back without anyone having noticed.
    return pct === null && connected && !asked ? askServer() : pct;
  }

  function setHabitCheck(
    boardId: string,
    goal: Pick<HomePick, 'goal_id' | 'title'>,
    date: string,
    checked: boolean,
  ): Promise<ChangeResult> {
    return change({
      kind: 'habit',
      board_id: boardId,
      goal_id: goal.goal_id,
      title: goal.title,
      date,
      checked,
    });
  }

  function close(): void {
    session = null;
    ownSaves.clear();
    status = initialStatus();
    update({});
  }

  return {
    /**
     * Starts for the signed-in user. Data of anyone else on this device is
     * removed first. Without a connection, `readOfflineOwner` gives the id.
     */
    async open(userId: string): Promise<void> {
      if (!IdSchema.safeParse(userId).success) throw new AppError('invalid_input');
      if (session?.userId === userId) return void sync();
      const opened = { userId, store: createUserStore(storage, userId, maxChars) };
      session = null;
      ownSaves.clear();
      await locked(async () => {
        // Failing to clean up is no reason to stop: records are kept per user.
        await opened.store.claim().catch(() => undefined);
        session = opened;
      });
      const queue = await readQueue(opened).catch((): ChangeQueue => ({
        changes: [],
        notices: [],
      }));
      if (session !== opened) return;
      status = initialStatus();
      update(counts(queue));
      void sync();
    },

    /** Stops using the data without removing it: the login expired, not a logout. */
    close,

    /**
     * Removes everything from this device. Call it before `signOut` and after
     * an account was deleted. Changes that were not sent are gone, so warn
     * first (`describeLogoutLoss`). Rejects when something could not be removed.
     */
    async wipe(): Promise<void> {
      close();
      await locked(() => clearOfflineData(storage));
    },

    /** Reports what the device says about its connection. */
    setOnline(online: boolean): void {
      const returned = online && !connected;
      connected = online;
      if (returned) answered = true;
      update({});
      if (returned) void sync();
    },

    getStatus: (): OfflineStatus => status,

    subscribe(listener: (status: OfflineStatus) => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    listBoards,
    readPlan,
    sync,

    /**
     * Counts what waits on this device, other tabs included. Call it before
     * asking whether to sign out: the status only knows this tab's changes.
     */
    async recount(): Promise<number> {
      const at = current();
      const queue = await readQueue(at);
      if (session === at) update(counts(queue));
      return queue.changes.length;
    },

    /** Marks a pick done; for a habit, checks today's date. */
    async completeGoal(
      boardId: string,
      pick: Pick<HomePick, 'kind' | 'goal_id' | 'cell_id' | 'title' | 'progress_pct'>,
      clock: Pick<TodayClock, 'today'>,
    ): Promise<ChangeResult> {
      return pick.kind === 'habit'
        ? setHabitCheck(boardId, pick, clock.today, true)
        : changeProgress(boardId, pick, { pct: 100, status: 'done' });
    },

    /**
     * Takes a completion back: a goal returns to the progress it had before,
     * a habit loses the check of the date in `clock`. Rejects when nothing on
     * this device says what that progress was: a guess would lose it.
     */
    async uncompleteGoal(
      boardId: string,
      pick: Pick<HomePick, 'kind' | 'goal_id' | 'cell_id' | 'title'>,
      clock: Pick<TodayClock, 'today'>,
    ): Promise<ChangeResult> {
      if (pick.kind === 'habit') return setHabitCheck(boardId, pick, clock.today, false);
      const pct = await findBeforeDone(current(), boardId, pick.goal_id);
      if (pct === null) {
        throw new AppError(
          'offline',
          '완료하기 전 진행률을 이 기기에서 알 수 없어요. 인터넷에 연결하고 다시 시도해 주세요.',
        );
      }
      return changeProgress(
        boardId,
        { ...pick, progress_pct: 100 },
        { pct, status: statusOf(pct), undo: true },
      );
    },

    /** Adds one step to a goal's progress. Quick taps add up. */
    async addProgress(
      boardId: string,
      pick: Pick<HomePick, 'goal_id' | 'cell_id' | 'title' | 'progress_pct' | 'can_add_progress'>,
      step: number = PROGRESS_STEP,
    ): Promise<ChangeResult> {
      if (!pick.can_add_progress) throw new AppError('invalid_input');
      const at = current();
      const waiting = (await readQueue(at).catch(() => null))?.changes
        .filter((item) => item.goal_id === pick.goal_id)
        .at(-1);
      const from =
        waiting?.kind === 'progress'
          ? waiting.target_pct
          : seenPct(pick.goal_id, pick.progress_pct);
      const pct = clampPct(from + step);
      return changeProgress(boardId, pick, { pct, status: statusOf(pct) });
    },

    /** Direct input on the goal sheet: a percentage, a status, a note. */
    async setProgress(
      goal: Pick<GoalNode, 'id' | 'board_id' | 'title' | 'progress_pct' | 'status'>,
      cellId: string | null,
      input: ProgressChangeInput,
      /** `undo`: takes a change back; `goal.progress_pct` is the value that one set. */
      options: { undo?: boolean } = {},
    ): Promise<ChangeResult> {
      const note = input.note?.trim() || null;
      if (input.progress_pct === undefined && input.status === undefined) {
        throw new AppError('invalid_input');
      }
      if (note !== null && note.length > 2000) throw new AppError('invalid_input');
      const target = applyProgressInput(goal, input);
      return changeProgress(
        goal.board_id,
        { goal_id: goal.id, cell_id: cellId, title: goal.title, progress_pct: goal.progress_pct },
        { pct: target.progress_pct, status: target.status, note, undo: options.undo },
      );
    },

    /** Takes a recent change back; one that was never sent is just dropped. */
    async undoChange(boardId: string, recent: RecentChange): Promise<ChangeResult> {
      if (!recent.undoable) {
        throw new AppError('invalid_input', '그 뒤에 다시 바뀌어서 되돌릴 수 없어요.');
      }
      if (recent.kind === 'habit') {
        if (recent.habit_date === null) throw new AppError('invalid_input');
        return setHabitCheck(boardId, recent, recent.habit_date, false);
      }
      return changeProgress(
        boardId,
        { ...recent, progress_pct: recent.new_pct },
        { pct: recent.previous_pct, status: statusOf(recent.previous_pct), undo: true },
      );
    },

    /** Checks or unchecks a habit on a date (routine table). */
    setHabitCheck,

    /**
     * Answers a notice. `switch` takes the other choice of a conflict, or
     * sends a refused change again; `dismiss` leaves things as they are.
     */
    async resolveNotice(noticeId: string, answer: 'switch' | 'dismiss'): Promise<void> {
      const at = current();
      const queue = await editQueue(at, (stored) => {
        const notice = stored.notices.find((item) => item.id === noticeId);
        if (!notice) return null;
        const notices = stored.notices.filter((item) => item !== notice);
        if (answer === 'dismiss' || notice.kind === 'damaged') return { ...stored, notices };
        const again = {
          id: newChangeId(),
          made_at: now().toISOString(),
          attempt: null,
          failures: 0,
        };
        const old = notice.change;
        if (notice.kind === 'refused' && notice.reason === 'server_error') {
          // Nobody knows whether it was applied, so it stays the same change.
          return {
            changes: [...stored.changes, { ...old, made_at: again.made_at, failures: 0 }],
            notices,
          };
        }
        let next: QueuedChange;
        if (old.kind === 'habit') {
          next = { ...old, ...again };
        } else if (notice.kind === 'replaced_other') {
          const pct = notice.other_pct;
          const base_pct = old.target_pct;
          const target = { base_pct, target_pct: pct, target_status: statusOf(pct) };
          next = { ...old, ...again, ...target, note: null, is_undo: false };
        } else {
          const base_pct = notice.kind === 'kept_other' ? notice.other_pct : old.base_pct;
          next = { ...old, ...again, base_pct, is_undo: false };
        }
        return { changes: [...stored.changes, next], notices };
      });
      update({ ...counts(queue), ...dataChanged() });
      await sync();
    },
  };
}

export type OfflineApi = ReturnType<typeof createOfflineApi>;
