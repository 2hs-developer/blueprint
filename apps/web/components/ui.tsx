'use client';

import { COPY } from '@blueprint/client';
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
} from 'react';
import type { ToastAction } from '../lib/goal-saves';
import { openerOf, returnFocus, watchPresses } from '../lib/sheet-focus';
import { CloseIcon, LeftIcon } from './icons';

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

/** Inline error with what to do next. Errors never rely on a toast alone. */
export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="banner banner-error" role="alert">
      <span>{message}</span>
      {onRetry ? (
        <Button variant="secondary" block={false} onClick={onRetry}>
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
        if (wanted.current && !ref.current?.open) onClose();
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
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    // Nothing closes the question while its answer is being carried out.
    <Sheet open={open} onClose={() => !busy && onClose()} title={title} dialog>
      <p className="muted">{message}</p>
      {error ? <ErrorBanner message={error} /> : null}
      <div className="stack">
        <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          {cancelLabel}
        </Button>
      </div>
    </Sheet>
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
    <div className="toast-area" role="status">
      {current ? (
        <div className="toast">
          <span>{current.message}</span>
          {current.action ? (
            <button
              type="button"
              onClick={() => {
                setCurrent(null);
                current.action?.run();
              }}
            >
              {current.action.label}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
  return { toast, show, visible: current !== null };
}

/** True while the browser reports no network. Phase 1 is online only. */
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

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return <ErrorBanner message="인터넷 연결이 필요해요." onRetry={() => window.location.reload()} />;
}

export function LoadingScreen() {
  return (
    <main className="screen" aria-busy="true" aria-label="불러오는 중">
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
