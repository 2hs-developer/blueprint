import { LARGE_TEXT_FROM } from '@blueprint/client';
import { useEffect, useSyncExternalStore, type RefObject } from 'react';

const onResize = (changed: () => void) => {
  window.addEventListener('resize', changed);
  return () => window.removeEventListener('resize', changed);
};
const isLarge = () =>
  parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 > LARGE_TEXT_FROM;

/** The person set large text in the browser: the parts then change their layout. */
export const useLargeText = () => useSyncExternalStore(onResize, isLarge, () => false);

/**
 * iOS keeps the page height when the keyboard opens; `--keyboard` says how much
 * it covers. (Android makes the page shorter: see `viewport` in app/layout.tsx.)
 */
export function useKeyboardSpace(element: RefObject<HTMLElement | null>, active = true) {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) return;
    const update = () => {
      // Zooming in with two fingers also makes the visible part smaller.
      const covered =
        viewport.scale > 1.01
          ? 0
          : Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      element.current?.style.setProperty('--keyboard', `${Math.round(covered)}px`);
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, [element, active]);
}

export const classes = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(' ');
