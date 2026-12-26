import { createStartDraftStore, laterLine, type StartProvider } from '@blueprint/client';
import type { OfflineStorage, StartDraftRead, StartViewer } from '@blueprint/client';
import { checkPlanText, dayOf, startChoice, startInJanuary } from '@blueprint/core';
import type { LocalClock, StartChoice } from '@blueprint/core';
import type { PlanDraft, PlanStart } from '@blueprint/shared-types';

/** The new first flow. Off until `make-plan` and `start_plan` are deployed. */
export const START_FLOW = process.env.NEXT_PUBLIC_START_FLOW === '1';

const KNOWN: readonly StartProvider[] = ['kakao', 'naver', 'google', 'apple'];
/** Simple logins that are set up on the server ("kakao,google"); none today. */
export const PROVIDERS: readonly StartProvider[] = KNOWN.filter((provider) =>
  (process.env.NEXT_PUBLIC_LOGIN_PROVIDERS ?? '').split(',').includes(provider),
);

/** What is agreed to: the day LEGAL was last changed. Belongs next to LEGAL. */
export const TERMS_VERSION = '2026-12-26';

/** Which of the two ways the button was pressed for. */
export type StartWay = 'line' | 'hand';

const EXTRA_KEY = 'blueprint.start.web';
interface Extra {
  way?: StartWay;
  /** The plan (`make_id`) that was moved to 1 January. */
  january?: string;
}

const storage: OfflineStorage = {
  getItem: async (key) => window.localStorage.getItem(key),
  setItem: async (key, value) => window.localStorage.setItem(key, value),
  removeItem: async (key) => window.localStorage.removeItem(key),
  getAllKeys: async () => Object.keys(window.localStorage),
};

/** What is typed and not a plan yet, on this device. */
export const startDrafts = createStartDraftStore(storage);

export function readExtra(): Extra {
  try {
    return JSON.parse(window.localStorage.getItem(EXTRA_KEY) ?? '{}') as Extra;
  } catch {
    return {};
  }
}

export function saveExtra(change: Extra): void {
  try {
    window.localStorage.setItem(EXTRA_KEY, JSON.stringify({ ...readExtra(), ...change }));
  } catch {
    // A private window: only what is remembered for the next visit is lost.
  }
}

/** On every sign-out, after deleting the account, and once a plan started. */
export async function clearStartDraft(): Promise<void> {
  try {
    window.localStorage.removeItem(EXTRA_KEY);
  } catch {
    return;
  }
  await startDrafts.clear();
}

/** Someone who pressed the button before signing in: go on by itself. */
export async function wantsPlan(viewer: StartViewer): Promise<boolean> {
  const read = await startDrafts.read(viewer);
  return read.state === 'own' && read.draft.pressed;
}

export function localClock(now: Date = new Date()): LocalClock {
  const pad = (value: number) => String(value).padStart(2, '0');
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    hour: now.getHours(),
  };
}

export function choiceOf(clock: LocalClock, end: string | null, january: boolean): StartChoice {
  const choice = startChoice(clock, end);
  return (january && startInJanuary(choice, clock)) || choice;
}

/** A plan that waited some days: nothing is due before it starts. */
export function dueFrom(draft: PlanDraft, start: string): PlanDraft {
  const late = (due: string | null) => due !== null && due < start;
  if (!draft.areas.some(({ items }) => items.some((item) => late(item.due_date)))) return draft;
  return {
    ...draft,
    areas: draft.areas.map((area) => ({
      ...area,
      items: area.items.map((item) => (late(item.due_date) ? { ...item, due_date: start } : item)),
    })),
  };
}

export type LineNote = 'limit' | 'next_day' | null;

/** Where a member goes on. */
export type FirstStep =
  | { step: 'making'; line: string; ask: boolean }
  | { step: 'three' }
  | { step: 'hand' }
  | { step: 'line'; line: string; note: LineNote; unclear: boolean };

/** What was typed here and what the server has, in the order they were written. */
export function firstStep(
  device: StartDraftRead,
  way: StartWay | undefined,
  server: PlanStart | null,
  clock: LocalClock,
): FirstStep {
  const draft = device.state === 'own' || device.state === 'unclaimed' ? device.draft : null;
  const pressed = device.state === 'own' && device.draft.pressed;
  if (pressed && way === 'hand' && draft?.hand?.items.length) return { step: 'hand' };
  const typed = draft?.line.trim() ?? '';
  const ready = server?.draft ? server.making === 'ready' : false;
  if (laterLine(draft, server) === 'device') {
    // Words that need a person or more of them wait in the text box.
    if (pressed && checkPlanText(typed) === 'ok') {
      return { step: 'making', line: typed, ask: true };
    }
    // A finished plan is not hidden behind words that were never sent.
    if (ready && device.state === 'own') return { step: 'three' };
    return { step: 'line', line: draft!.line, note: null, unclear: false };
  }
  if (!server) return { step: 'line', line: '', note: null, unclear: false };
  if (server.making === 'making') return { step: 'making', line: server.line, ask: false };
  if (ready) return { step: 'three' };
  if (pressed && server.making !== 'limited') {
    return { step: 'making', line: server.line, ask: true };
  }
  if (server.draft) return { step: 'three' };
  const made = localClock(new Date(server.making_since));
  return {
    step: 'line',
    line: server.line,
    note: server.making !== 'limited' ? null : dayOf(made) < dayOf(clock) ? 'next_day' : 'limit',
    unclear: server.making === 'unclear',
  };
}

const MAILBOXES: readonly [RegExp, string][] = [
  [/@naver\.com$/i, 'https://mail.naver.com'],
  [/@(gmail|googlemail)\.com$/i, 'https://mail.google.com'],
  [/@(daum\.net|hanmail\.net)$/i, 'https://mail.daum.net'],
];
/** Where this address is read, if it is one we know. */
export const mailboxOf = (email: string): string | null =>
  MAILBOXES.find(([address]) => address.test(email.trim()))?.[1] ?? null;
