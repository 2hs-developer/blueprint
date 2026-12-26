'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { focusHeading } from '../start';

/**
 * The step is in the address (`?step=mail`), so the browser's back button goes
 * one step back. What was typed is kept outside, and nothing is lost by it.
 */
export function useSteps<S extends string>(steps: readonly S[], initial: S) {
  const asked = useSearchParams().get('step');
  const step = steps.find((one) => one === asked) ?? initial;
  /** Steps of this visit that the browser can go back to. */
  const depth = useRef(0);

  useEffect(() => {
    const left = () => {
      depth.current = Math.max(0, depth.current - 1);
    };
    window.addEventListener('popstate', left);
    return () => window.removeEventListener('popstate', left);
  }, []);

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
      depth.current += 1;
      window.history.pushState(null, '', address(next));
    },
    [address],
  );
  /** In place of this step: nobody comes back to it. */
  const replace = useCallback(
    (next: S) => window.history.replaceState(null, '', address(next)),
    [address],
  );
  /** `parent` when this step was opened by its address. */
  const back = useCallback(
    (parent: S) => {
      if (depth.current > 0) window.history.back();
      else replace(parent);
    },
    [replace],
  );
  return { step, go, replace, back };
}
