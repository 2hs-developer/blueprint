'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useLayoutEffect, useRef } from 'react';
import { afterSheets, pushStep } from '../../lib/sheet-back';
import { focusHeading } from '../start';

/** In the state of the history: how many steps before this one can be gone back to. */
const DEPTH = 'bpSteps';
const depth = (): number =>
  Number((window.history.state as Record<string, unknown> | null)?.[DEPTH] ?? 0);

/**
 * The step is in the address (`?step=mail`), so the browser's back button goes
 * one step back. What was typed is kept outside, and nothing is lost by it.
 */
export function useSteps<S extends string>(steps: readonly S[], initial: S) {
  const asked = useSearchParams().get('step');
  const step = steps.find((one) => one === asked) ?? initial;
  const shown = useRef(step);
  useLayoutEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    window.scrollTo(0, 0);
    focusHeading();
  }, [step]);

  const address = useCallback(
    (next: S) => {
      const params = new URLSearchParams(window.location.search);
      if (next === initial) params.delete('step');
      else params.set('step', next);
      const query = params.toString();
      return `${window.location.pathname}${query ? `?${query}` : ''}`;
    },
    [initial],
  );
  const go = useCallback(
    (next: S) => {
      pushStep({ [DEPTH]: depth() + 1 }, address(next));
    },
    [address],
  );
  /** In place of this step: nobody comes back to it. */
  const replace = useCallback(
    (next: S) => window.history.replaceState({ [DEPTH]: depth() }, '', address(next)),
    [address],
  );
  /** `parent` when this step was opened by its address. */
  const back = useCallback(
    (parent: S) =>
      afterSheets(() => {
        if (depth() > 0) window.history.back();
        else replace(parent);
      }),
    [replace],
  );
  return { step, go, replace, back };
}
