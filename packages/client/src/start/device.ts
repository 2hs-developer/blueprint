import type { HandItem } from '@blueprint/core';
import {
  IdSchema,
  PLAN_START_KEEP_DAYS,
  PlanItemIdSchema,
  PlanItemSchema,
  TimestampSchema,
  type PlanStart,
} from '@blueprint/shared-types';
import { newChangeId } from '../change-id.js';
import { defaultLock, type OfflineLock, type OfflineStorage } from '../offline/storage.js';

/**
 * Not under `OFFLINE_KEY_PREFIX`: everything there goes when the web opens
 * signed out, and what was typed before signing up must not.
 */
export const START_DRAFT_KEY = 'blueprint.start';
const VERSION = 1;
const KEEP_MS = PLAN_START_KEEP_DAYS * 24 * 60 * 60 * 1000;

/** Lines written by hand. Before login they are on this device only. */
export interface HandDraft {
  /** The text box as it is. */
  text: string;
  /** `readPlanLines(text, items)`, with what the person changed. */
  items: HandItem[];
  picks: string[];
  /** For `start_plan`, so that pressing twice makes one plan. */
  change_id: string;
  /**
   * `start_plan` was asked with exactly these lines, and the answer may be
   * lost. Other lines get a new `change_id`: they are another plan.
   */
  sent?: true;
}

/** Which button was pressed: the line for the AI, or the list written by hand. */
export type StartWay = 'line' | 'hand';

/** What was typed on this device and is not a plan yet. */
export interface StartDraft {
  line: string;
  /** When `line` last changed: the later one of device and server is used. */
  line_at: string;
  /** The button was pressed: go on by itself after login. */
  pressed: boolean;
  /** Which button it was; null before any, and in a draft kept by an older version. */
  way: StartWay | null;
  /**
   * The plan that was moved to 1 January: its `make_id`, or the `change_id` of
   * `hand`. Another plan starts as usual, so compare before using it.
   */
  january: string | null;
  /** The address given at sign-up or login; null while still a guest. */
  email: string | null;
  hand: HandDraft | null;
  /**
   * The account it belongs to, once someone signed in has it. Decides before
   * `email`: a simple login may come without an address.
   */
  user_id?: string;
  /** Kept by someone signed in: not shown to a guest, also when the login ran out. */
  member?: true;
  /** When anything last changed; 7 days later it is gone. */
  saved_at: string;
}

export type StartDraftEdit = Partial<
  Pick<StartDraft, 'line' | 'pressed' | 'way' | 'january' | 'email'>
> & {
  /** Null removes it. A new one gets its change id here. */
  hand?: Omit<HandDraft, 'change_id' | 'sent'> | null;
  /** The lines are on their way to `start_plan` now. */
  sent?: true;
};

/** The signed-in person; null for a guest. */
export type StartViewer = { id: string; email: string | null } | null;

export type StartDraftRead =
  /** `own`: go on by itself when `pressed`. */
  | { state: 'own'; draft: StartDraft }
  /**
   * Typed before anyone gave an address, and now someone is signed in. Show
   * it in the text box, but let the person press the button.
   */
  | { state: 'unclaimed'; draft: StartDraft }
  /** Someone else's: it is not handed out. */
  | { state: 'other' }
  | { state: 'none' };

const sameAddress = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function check(condition: boolean): asserts condition {
  if (!condition) throw new TypeError('invalid start draft');
}

function parseHand(value: unknown): HandDraft | null {
  if (value === null) return null;
  const raw = value as Record<string, unknown>;
  check(typeof raw.text === 'string' && Array.isArray(raw.items));
  const items = (raw.items as Record<string, unknown>[]).map((item): HandItem => {
    check(typeof item.source === 'string');
    return {
      ...PlanItemSchema.parse(item),
      source: item.source,
      ...(item.edited === true ? { edited: true } : {}),
    };
  });
  return {
    text: raw.text,
    items,
    picks: PlanItemIdSchema.array().parse(raw.picks),
    change_id: IdSchema.parse(raw.change_id),
    ...(raw.sent === true ? { sent: true } : {}),
  };
}

function parseDraft(text: string): StartDraft {
  const raw = JSON.parse(text) as Record<string, unknown>;
  check(raw.version === VERSION && typeof raw.line === 'string');
  check(typeof raw.pressed === 'boolean');
  check(raw.email === null || typeof raw.email === 'string');
  return {
    line: raw.line,
    line_at: TimestampSchema.parse(raw.line_at),
    pressed: raw.pressed,
    way: raw.way === 'line' || raw.way === 'hand' ? raw.way : null,
    january: typeof raw.january === 'string' ? raw.january : null,
    email: raw.email,
    hand: parseHand(raw.hand),
    ...(typeof raw.user_id === 'string' ? { user_id: raw.user_id } : {}),
    ...(raw.member === true ? { member: true } : {}),
    saved_at: TimestampSchema.parse(raw.saved_at),
  };
}

/** The same text for the same content, whatever order its keys are in. */
const contentOf = ({ text, items, picks }: Pick<HandDraft, 'text' | 'items' | 'picks'>): string =>
  JSON.stringify([text, items, picks], (_, value: unknown) =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );

/** The lines to keep, with the number of the plan they are to become. */
function handAfter(old: HandDraft | null, { hand, sent }: StartDraftEdit): HandDraft | null {
  if (hand === null) return null;
  if (!hand) return old && (sent ? { ...old, sent } : old);
  const { text, items, picks } = hand;
  const lines = { text, items, picks };
  const same = old !== null && contentOf(lines) === contentOf(old);
  return {
    ...lines,
    change_id: old && (same || !old.sent) ? old.change_id : newChangeId(),
    ...(sent || (same && old.sent) ? { sent: true } : {}),
  };
}

/**
 * Keeps what is typed until it is a plan (1-start.md 4-1): through a reload, a
 * closed app and signing up. Call `clear` on every sign-out, after deleting
 * the account, and once the plan has started.
 */
export function createStartDraftStore(
  storage: OfflineStorage,
  options: { now?: () => Date; lock?: OfflineLock } = {},
) {
  const now = options.now ?? (() => new Date());
  const lock = options.lock ?? defaultLock(storage);
  const locked = <T>(task: () => Promise<T>) => lock('blueprint.start', task);

  async function load(): Promise<StartDraft | null> {
    const text = await storage.getItem(START_DRAFT_KEY);
    if (text === null) return null;
    try {
      const draft = parseDraft(text);
      if (now().getTime() - Date.parse(draft.saved_at) < KEEP_MS) return draft;
    } catch {
      // Unreadable: nothing to give back.
    }
    await storage.removeItem(START_DRAFT_KEY);
    return null;
  }

  function sort(draft: StartDraft | null, viewer: StartViewer): StartDraftRead {
    if (!draft) return { state: 'none' };
    if (!viewer) return draft.member ? { state: 'other' } : { state: 'own', draft };
    if (draft.user_id !== undefined) {
      return draft.user_id === viewer.id ? { state: 'own', draft } : { state: 'other' };
    }
    if (draft.email === null) return { state: 'unclaimed', draft };
    return viewer.email && sameAddress(viewer.email, draft.email)
      ? { state: 'own', draft }
      : { state: 'other' };
  }

  return {
    /** Never rejects: a device that keeps nothing has nothing to give back. */
    read(viewer: StartViewer): Promise<StartDraftRead> {
      return locked(async () => sort(await load(), viewer)).catch(() => ({ state: 'none' }));
    },

    /**
     * Saves while typing. For a signed-in person it becomes theirs; what
     * someone else left is replaced, not added to. Resolves with false when
     * this device cannot keep it (private window, no room): then do not say
     * that it was saved.
     */
    save(edit: StartDraftEdit, viewer: StartViewer): Promise<boolean> {
      return locked(async () => {
        const found = sort(await load(), viewer);
        const at = now().toISOString();
        const old: StartDraft =
          found.state === 'own' || found.state === 'unclaimed'
            ? found.draft
            : {
                line: '',
                line_at: at,
                pressed: false,
                way: null,
                january: null,
                email: null,
                hand: null,
                saved_at: at,
              };
        const line = edit.line ?? old.line;
        const next: StartDraft = {
          line,
          line_at: line === old.line ? old.line_at : at,
          pressed: edit.pressed ?? old.pressed,
          way: edit.way === undefined ? old.way : edit.way,
          january: edit.january === undefined ? old.january : edit.january,
          email: viewer ? viewer.email || null : edit.email === undefined ? old.email : edit.email,
          hand: handAfter(old.hand, edit),
          ...(viewer ? { user_id: viewer.id, member: true } : {}),
          saved_at: at,
        };
        await storage.setItem(START_DRAFT_KEY, JSON.stringify({ version: VERSION, ...next }));
        return true;
      }).catch(() => false);
    },

    /** Rejects when it could not be removed, like `wipe` of the offline data. */
    clear(): Promise<void> {
      return locked(() => storage.removeItem(START_DRAFT_KEY));
    },
  };
}

export type StartDraftStore = ReturnType<typeof createStartDraftStore>;

/**
 * Which line to go on with after login: the one written later. The same words
 * are the server's, which may already have a plan for them.
 */
export function laterLine(
  device: Pick<StartDraft, 'line' | 'line_at'> | null,
  server: Pick<PlanStart, 'line' | 'making_since'> | null,
): 'device' | 'server' | null {
  const typed = device?.line.trim() ?? '';
  if (!typed) return server ? 'server' : null;
  if (!server || !server.line) return 'device';
  if (typed === server.line) return 'server';
  return Date.parse(device!.line_at) > Date.parse(server.making_since) ? 'device' : 'server';
}
