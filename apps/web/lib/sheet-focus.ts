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
  focusHeading();
}

/** To the page's heading: what is new on screen starts there. */
export function focusHeading() {
  const heading = document.querySelector<HTMLElement>('main h1');
  heading?.setAttribute('tabindex', '-1');
  heading?.focus({ preventScroll: true });
}

/**
 * Before a message goes away with the button that was pressed in it: to the
 * goal it was about, or to what stands for it on this screen.
 */
export function focusGoal(goalId: string, from: HTMLElement, byKeyboard: boolean) {
  const sheet = from.closest('dialog');
  const target = sheet
    ? (sheet.querySelector<HTMLElement>('[role=slider]') ?? sheet.querySelector('h2'))
    : document.querySelector<HTMLElement>(`main [data-goal="${goalId}"]`);
  // A finger is already where it wants to be: the page does not jump.
  if (target) target.focus({ preventScroll: !byKeyboard });
  else if (!sheet) focusHeading();
}
