'use client';

import { COPY, type ToastAction } from '@blueprint/client';
import Image from 'next/image';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { useBackClosesSheets, useSheetBack } from '../lib/sheet-back';
import { focusGoal, openerOf, returnFocus, watchPresses } from '../lib/sheet-focus';
import { useSlow } from '../lib/use-slow';
import { CloseIcon, LeftIcon } from './icons';
import { SlowScreen } from './slow-screen';

export type { ToastAction };

if (typeof document !== 'undefined') watchPresses(document);

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  block?: boolean;
  /** Shows a waiting label and blocks double submits. */
  busy?: boolean;
}

/** The one button spec (packages/client `button`): 56px high, 16px radius, 16px medium. */
export function Button({
  variant = 'primary',
  block = true,
  busy,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      className={`btn btn-${variant}${block ? ' btn-block' : ''}`}
      disabled={rest.disabled || busy}
      aria-busy={busy || undefined}
    >
      {busy ? '잠시만요…' : children}
    </button>
  );
}

export function ButtonLink({
  href,
  variant = 'primary',
  block = true,
  children,
}: {
  href: string;
  variant?: Variant;
  block?: boolean;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={`btn btn-${variant}${block ? ' btn-block' : ''}`}>
      {children}
    </Link>
  );
}

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string | null;
  hint?: string;
}

export function TextField({ label, error, hint, ...rest }: TextFieldProps) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      />
      {error ? (
        <p id={`${id}-error`} className="field-error" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="caption">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * A title to write: one paragraph that grows to as many lines as it needs, so
 * a long one is seen whole. Enter saves, as in a one-line field.
 */
export function TitleField({
  label,
  error,
  value,
  onChange,
  ...rest
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'> & {
  label: string;
  error?: string | null;
  value: string;
  onChange(value: string): void;
}) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = field.current;
    // `field-sizing` in globals.css does this where the browser can.
    if (!element || CSS.supports('field-sizing', 'content')) return;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`;
  }, [value]);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea
        {...rest}
        ref={field}
        id={id}
        className="input title-input"
        rows={1}
        enterKeyHint="done"
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value.replace(/\s*[\r\n]+\s*/g, ' '))}
        onKeyDown={(event) => {
          // Enter also ends a Korean syllable that is being composed.
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
      />
      {error ? (
        <p id={`${id}-error`} className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Inline error with what to do next. Errors never rely on a toast alone. */
export function ErrorBanner({
  message,
  onRetry,
  busy,
}: {
  message: string;
  onRetry?: () => void;
  busy?: boolean;
}) {
  return (
    <div className="banner banner-error" role="alert">
      <span>{message}</span>
      {onRetry ? (
        <Button variant="secondary" block={false} busy={busy} onClick={onRetry}>
          다시 시도
        </Button>
      ) : null}
    </div>
  );
}

export function InfoBanner({ children }: { children: ReactNode }) {
  return (
    <div className="banner" role="status">
      {children}
    </div>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      className="progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Back (and an optional action) on one line; the page's sentence below it. */
export function Header({
  title,
  backHref,
  onBack,
  right,
  quiet = false,
}: {
  title: string;
  backHref?: string;
  onBack?: () => void;
  right?: ReactNode;
  /** The page has its own large sentence: show the title small, in the bar. */
  quiet?: boolean;
}) {
  return (
    <header>
      <div className="nav">
        {backHref ? (
          <Link href={backHref} className="icon-btn" aria-label={COPY.common.back}>
            <LeftIcon />
          </Link>
        ) : onBack ? (
          <button type="button" className="icon-btn" aria-label={COPY.common.back} onClick={onBack}>
            <LeftIcon />
          </button>
        ) : null}
        {quiet ? <span className="nav-title">{title}</span> : <span className="grow" />}
        {right}
      </div>
      {quiet || !title ? null : <h1 className="title page-title">{title}</h1>}
    </header>
  );
}

export function Brand() {
  return (
    <div className="brand">
      <Image src="/logo-mark.png" alt="" width={32} height={32} priority />
      Blueprint
    </div>
  );
}

/** A screen that only tells one thing: everything in the middle, buttons below. */
export function Message({
  title,
  help,
  children,
}: {
  title: string;
  help?: string | null;
  /** What stands above the sentence (mascot, small board). */
  children?: ReactNode;
}) {
  return (
    <div className="message">
      {children}
      <h1 className="title">{title}</h1>
      {help ? <p className="muted">{help}</p> : null}
    </div>
  );
}

/**
 * Bottom sheet (or centered dialog) on the native <dialog>: focus is trapped,
 * Esc and a tap on the dimmed background close it, and it stays above the
 * on-screen keyboard.
 */
export function Sheet({
  open,
  onClose,
  title,
  caption,
  onBack,
  dialog = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Small line in the top row; the title then gets a line of its own. */
  caption?: string | null;
  /** Shows a back arrow in the top row, for a step inside the sheet. */
  onBack?: () => void;
  dialog?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // The native close event also fires when we close the dialog ourselves;
  // only a close the user caused (Escape) should be reported.
  const wanted = useRef(open);
  const pressedOutside = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  // A question and a step inside a sheet both lead back to something.
  useSheetBack(useBackClosesSheets() && open, onBack ?? onClose, dialog || onBack ? 2 : 1);

  useEffect(() => {
    wanted.current = open;
    const element = ref.current;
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

  // Many sheets are taken away while open. Close it before it leaves the page,
  // or the keyboard focus is lost with it.
  useLayoutEffect(() => {
    const element = ref.current;
    return () => {
      wanted.current = false;
      if (!element?.open) return;
      element.close();
      returnFocus(opener.current);
    };
  }, []);

  // Start at the field to fill in, else at the title, when the sheet opens and
  // when a step inside it changes.
  useEffect(() => {
    if (!open) return;
    const field = ref.current?.querySelector<HTMLElement>('[data-autofocus]');
    (field ?? document.getElementById(titleId))?.focus();
  }, [open, title, titleId]);

  // iOS keeps the page height when the keyboard opens, so lift the sheet by
  // what the keyboard covers. (Android resizes the page: see `viewport`.)
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!open || !viewport) return;
    const update = () => {
      const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      ref.current?.style.setProperty('--keyboard', `${Math.round(covered)}px`);
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, [open]);

  const heading = (
    <h2 id={titleId} className="sheet-title" tabIndex={-1}>
      {title}
    </h2>
  );
  const ownLine = dialog || caption !== undefined || onBack !== undefined;

  return (
    <dialog
      ref={ref}
      className={`sheet${dialog ? ' is-dialog' : ''}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // The owner decides; a dialog that is busy stays open.
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        // The browser can still close it by itself (a second Escape).
        if (!wanted.current || ref.current?.open) return;
        onClose();
        // The owner kept it, for example because something could not be saved.
        window.setTimeout(() => {
          if (wanted.current && ref.current && !ref.current.open) ref.current.showModal();
        }, 0);
      }}
      onPointerDown={(event) => {
        pressedOutside.current = event.target === ref.current;
      }}
      onClick={(event) => {
        // Only a press that also began outside: not the end of a drag.
        if (pressedOutside.current && event.target === ref.current) onClose();
      }}
    >
      {open ? (
        <div className="sheet-body">
          {dialog ? null : (
            <>
              <span className="grab" aria-hidden="true" />
              <div className="sheet-top">
                {onBack ? (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={COPY.common.back}
                    onClick={onBack}
                  >
                    <LeftIcon />
                  </button>
                ) : ownLine ? (
                  <span className="caption">{caption}</span>
                ) : (
                  heading
                )}
                <button
                  type="button"
                  className="icon-btn end"
                  aria-label={COPY.common.close}
                  onClick={onClose}
                >
                  <CloseIcon />
                </button>
              </div>
            </>
          )}
          {ownLine ? heading : null}
          {children}
        </div>
      ) : null}
    </dialog>
  );
}

/** Two-step confirmation for destructive actions (sign out, revoke a token). */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = COPY.common.cancel,
  danger = false,
  keep = false,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  /** Staying is the safe answer: it gets the main button, confirming the quiet one. */
  keep?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const confirm = (
    <Button
      variant={keep ? 'ghost' : danger ? 'danger' : 'primary'}
      busy={busy}
      onClick={onConfirm}
    >
      {confirmLabel}
    </Button>
  );
  const stay = (
    <Button variant={keep ? 'primary' : 'ghost'} disabled={busy} onClick={onClose}>
      {cancelLabel}
    </Button>
  );
  return (
    // Nothing closes the question while its answer is being carried out.
    <Sheet open={open} onClose={() => !busy && onClose()} title={title} dialog>
      <p className="muted">{message}</p>
      {error ? <ErrorBanner message={error} /> : null}
      <div className="stack">
        {keep ? stay : confirm}
        {keep ? confirm : stay}
      </div>
    </Sheet>
  );
}

/** Where toasts appear: above the card or button that ends the screen. */
function ToastArea({ children }: { children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = area.current;
    // In a sheet it stands at the top (globals.css).
    if (!children || !element || element.closest('dialog')) return;
    const place = () => {
      const end = document
        .querySelector('main .bottom, main .st-tabs, main .st-buttons')
        ?.getBoundingClientRect();
      const inView = end && end.height > 0 && end.top < window.innerHeight;
      element.style.bottom = inView ? `${window.innerHeight - end.top + 16}px` : '';
    };
    place();
    window.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    };
  });
  return (
    <div ref={area} className="toast-area" role="status">
      {children}
    </div>
  );
}

/**
 * Short feedback at the bottom of the screen: 5 seconds when it can be undone,
 * otherwise 2. A new one replaces the one before.
 */
export function useToast() {
  const [current, setCurrent] = useState<{ message: string; action?: ToastAction } | null>(null);
  useEffect(() => {
    if (!current) return;
    const timer = window.setTimeout(() => setCurrent(null), current.action ? 5000 : 2000);
    return () => window.clearTimeout(timer);
  }, [current]);
  const show = useCallback(
    (message: string, action?: ToastAction) => setCurrent({ message, action }),
    [],
  );
  const toast = (
    <ToastArea>
      {current ? (
        <div className="toast">
          <span>{current.message}</span>
          {current.action ? (
            <button
              type="button"
              onClick={(event) => {
                const { action } = current;
                if (action?.goalId) {
                  focusGoal(action.goalId, event.currentTarget, event.detail === 0);
                }
                setCurrent(null);
                action?.run();
              }}
            >
              {current.action.label}
            </button>
          ) : null}
        </div>
      ) : null}
    </ToastArea>
  );
  return { toast, show, visible: current !== null };
}

const OFFLINE = '인터넷 연결이 필요해요.';

/** False while the browser reports no network. Phase 1 is online only. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

/** For screens with nothing to read again: it goes away with the connection. */
export function OfflineBanner() {
  return useOnline() ? null : <ErrorBanner message={OFFLINE} />;
}

/**
 * The one notice about reading a screen's data: no connection, or a load that
 * failed. Trying again reads the data; the page itself is never reloaded, as
 * that leaves the app while there is no connection.
 */
export function LoadNotice({
  failed = false,
  onRetry,
}: {
  failed?: boolean;
  onRetry(): Promise<void>;
}) {
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  if (online && !failed) return null;
  return (
    <ErrorBanner
      message={online ? COPY.common.loadFailed : OFFLINE}
      busy={busy}
      onRetry={() => {
        setBusy(true);
        void onRetry().finally(() => setBusy(false));
      }}
    />
  );
}

export function LoadingScreen() {
  if (useSlow()) return <SlowScreen />;
  return (
    <main className="screen is-loading" aria-busy="true" aria-label="불러오는 중">
      <div className="nav" />
      <div className="skeleton" style={{ width: 240, height: 32 }} />
      <div className="skeleton" style={{ height: 24 }} />
      <div className="skeleton" style={{ width: 168, height: 24 }} />
    </main>
  );
}

export function SetupNeeded() {
  return (
    <main className="screen">
      <Brand />
      <ErrorBanner message="서버 연결 설정이 없어요. 저장소 루트의 .env에 Supabase 주소와 공개 키를 넣고 다시 실행해 주세요." />
    </main>
  );
}
