'use client';

import { START_COPY } from '@blueprint/client';
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useSheetBack } from '../../lib/sheet-back';
import { openerOf, returnFocus, watchPresses } from '../../lib/sheet-focus';
import { IconButton, SmallAction } from './controls';
import { classes, useKeyboardSpace, useLargeText } from './hooks';
import './start.css';

if (typeof document !== 'undefined') watchPresses(document);

/**
 * A sheet from below, in the middle from 640px on. The native <dialog> keeps
 * the focus inside and the screen behind out of reach. The close button, "완료",
 * the dimmed background, Escape and the browser's Back all call `onClose`; the
 * owner may keep it open to show an error. With `onDismiss` the last three call
 * that instead: they must be able to close it whatever is in the fields.
 *
 * For a sheet opened from a sheet, keep one <Sheet> and change what is in it:
 * the last one closed then gives the focus back to what was pressed first.
 */
export function Sheet({
  open,
  onClose,
  onDismiss = onClose,
  levels,
  before,
  title,
  done = false,
  children,
}: {
  open: boolean;
  onClose(): void;
  onDismiss?(): void;
  /** How often Back has something to close here; see `useSheetBack`. */
  levels?: number;
  /** Right before the title. */
  before?: ReactNode;
  title: string;
  /** A sheet to change something: "완료" instead of the cross. */
  done?: boolean;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const large = useLargeText();
  // The native close event also fires when we close the dialog ourselves.
  const wanted = useRef(open);
  const pressedOutside = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  useKeyboardSpace(dialog, open);
  useSheetBack(open, onDismiss, levels);

  useEffect(() => {
    wanted.current = open;
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      opener.current = openerOf(element);
      element.showModal();
    }
    if (!open && element.open) {
      element.close();
      returnFocus(opener.current);
    }
  }, [open]);

  // Taken away while open: close it first, or the focus is lost with it.
  useLayoutEffect(() => {
    const element = dialog.current;
    return () => {
      wanted.current = false;
      if (!element?.open) return;
      element.close();
      returnFocus(opener.current);
    };
  }, []);

  // At the title, or at the field to fill in (`data-autofocus`).
  useEffect(() => {
    if (!open) return;
    if (dialog.current) dialog.current.scrollTop = 0;
    const field = dialog.current?.querySelector<HTMLElement>('[data-autofocus]');
    (field ?? document.getElementById(titleId))?.focus({ preventScroll: true });
  }, [open, title, titleId]);

  return (
    <dialog
      ref={dialog}
      className={classes('st st-sheet', large && 'is-large')}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // A file or select inside can also send this.
        if (event.target !== dialog.current) return;
        event.preventDefault();
        onDismiss();
      }}
      onClose={() => {
        // The browser can still close it by itself (a second Escape).
        if (!wanted.current || dialog.current?.open) return;
        onDismiss();
        // The owner kept it, for example because of an error in a field.
        window.setTimeout(() => {
          if (wanted.current && dialog.current && !dialog.current.open) dialog.current.showModal();
        }, 0);
      }}
      onPointerDown={(event) => {
        pressedOutside.current = event.target === dialog.current;
      }}
      onClick={(event) => {
        // Only a press that also began outside: not the end of a drag.
        if (pressedOutside.current && event.target === dialog.current) onDismiss();
      }}
    >
      {open ? (
        <div className="st-sheet-body">
          <div className="st-sheet-top">
            <h2 id={titleId} className="st-heading" tabIndex={-1}>
              {before}
              {title}
            </h2>
            {done ? (
              <SmallAction tone="accent" onClick={onClose}>
                {START_COPY.common.done}
              </SmallAction>
            ) : (
              <IconButton icon="close" name={START_COPY.common.close} onClick={onClose} />
            )}
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}
