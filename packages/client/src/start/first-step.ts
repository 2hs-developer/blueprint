import { checkPlanText, dayOf, type LocalClock } from '@blueprint/core';
import type { PlanStart } from '@blueprint/shared-types';
import { laterLine, type StartDraft, type StartDraftRead, type StartWay } from './device.js';
import { localClock } from './open-plan.js';

export type LineNote = 'limit' | 'next_day' | null;

/** Where a member goes on. */
export type FirstStep =
  /** `ask`: call the AI; else only wait for what the server is making. */
  | { step: 'making'; line: string; ask: boolean }
  | { step: 'three' }
  | { step: 'hand' }
  | { step: 'line'; line: string; note: LineNote; unclear: boolean };

/** Which button was pressed; for a draft that does not say it, from what is in it. */
export const wayOf = (draft: Pick<StartDraft, 'way' | 'line' | 'hand'>): StartWay =>
  draft.way ?? (draft.hand?.items.length && !draft.line.trim() ? 'hand' : 'line');

/** What was typed here and what the server has, in the order they were written. */
export function firstStep(
  device: StartDraftRead,
  server: PlanStart | null,
  clock: LocalClock,
): FirstStep {
  const draft = device.state === 'own' || device.state === 'unclaimed' ? device.draft : null;
  const pressed = device.state === 'own' && device.draft.pressed;
  if (pressed && draft?.hand?.items.length && wayOf(draft) === 'hand') return { step: 'hand' };
  const typed = draft?.line.trim() ?? '';
  const ready = server?.draft ? server.making === 'ready' : false;
  if (draft && laterLine(draft, server) === 'device') {
    // Words that need a person or more of them wait in the text box.
    if (pressed && checkPlanText(typed) === 'ok') return { step: 'making', line: typed, ask: true };
    // A finished plan is not hidden behind words that were never sent.
    if (ready && device.state === 'own') return { step: 'three' };
    return { step: 'line', line: draft.line, note: null, unclear: false };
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
