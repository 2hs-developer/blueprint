/** The button or link pressed last. Safari does not focus what is clicked. */
let pressed: HTMLElement | null = null;
const openers = new WeakMap<Element, HTMLElement | null>();

export function watchPresses(target: Document) {
  target.addEventListener(
    'click',
    (event) => {
      pressed = event.target instanceof Element ? event.target.closest('button, a') : null;
    },
    true,
  );
}

/** What opened a sheet. One opened from another sheet belongs to that one's opener. */
export function openerOf(dialog: HTMLElement): HTMLElement | null {
  const active = document.activeElement;
  let opener = active instanceof HTMLElement && active !== document.body ? active : pressed;
  for (let outer = opener?.closest('dialog'); outer; outer = opener?.closest('dialog')) {
    opener = openers.get(outer) ?? null;
  }
  openers.set(dialog, opener);
  return opener;
}

/** Back to what opened the sheet, or to the page's heading when that is gone. */
export function returnFocus(opener: HTMLElement | null) {
  // Another sheet took over.
  if (document.querySelector('dialog[open]')) return;
  if (opener?.isConnected) {
    opener.focus();
    return;
  }
  const heading = document.querySelector<HTMLElement>('main h1');
  heading?.setAttribute('tabindex', '-1');
  heading?.focus({ preventScroll: true });
}
