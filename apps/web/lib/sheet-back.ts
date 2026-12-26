'use client';

import { createContext, useContext, useEffect, useLayoutEffect, useRef } from 'react';

// The browser's Back closes the sheet on top and leaves the page as it was.
// While sheets are open there is one entry of the history for each of them, at
// the same address; an entry says how many (`SHEETS`).

const SHEETS = 'bpSheets';

interface OpenSheet {
  /** More than one when Back first goes a step back inside it. */
  levels: number;
  close(): void;
}

const open: OpenSheet[] = [];
/** The way back of a sheet that was closed by a button. */
let leaving = false;
let timer: number | undefined;
let waiting: (() => void)[] = [];

const here = (): number => Number((window.history.state as Record<string, unknown>)?.[SHEETS] ?? 0);
const wanted = () => open.reduce((sum, { levels }) => sum + levels, 0);

function settle() {
  if (leaving) return;
  const [now, goal] = [here(), wanted()];
  if (now > goal) {
    leaving = true;
    return window.history.go(goal - now);
  }
  for (let count = now + 1; count <= goal; count += 1) {
    window.history.pushState({ ...window.history.state, [SHEETS]: count }, '');
  }
  if (goal === 0) {
    const then = waiting;
    waiting = [];
    then.forEach((run) => run());
  }
}

/** After what React does with this press: a sheet may only change into another. */
function settleSoon() {
  window.clearTimeout(timer);
  timer = window.setTimeout(settle, 0);
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (leaving) leaving = false;
    else if (here() < wanted()) open.at(-1)?.close();
    settleSoon();
  });
}

/** Goes to another page once the entries of the closed sheets are gone. */
export function afterSheets(run: () => void): void {
  waiting.push(run);
  settleSoon();
}

/** Another step of this page: in place of the entry of a sheet that is closing. */
export function pushStep(state: Record<string, unknown> | null, address: string): void {
  if (here() > 0) window.history.replaceState(state, '', address);
  else window.history.pushState(state, '', address);
}

/** `close` is what Escape does; the owner may keep the sheet to show an error. */
export function useSheetBack(isOpen: boolean, close: () => void, levels = 1): void {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useLayoutEffect(() => {
    // An entry left by a reload with a sheet open goes too.
    if (!isOpen) return settleSoon();
    const sheet: OpenSheet = { levels, close: () => latest.current() };
    open.push(sheet);
    settleSoon();
    return () => {
      open.splice(open.indexOf(sheet), 1);
      settleSoon();
    };
  }, [isOpen, levels]);
}

/** Whether the sheets of `ui.tsx` below do this too: the plan screens do. */
export const BackClosesSheets = createContext(false);
export const useBackClosesSheets = () => useContext(BackClosesSheets);
