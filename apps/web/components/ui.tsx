'use client';

import Link from 'next/link';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  block?: boolean;
  /** Shows a waiting label and blocks double submits. */
  busy?: boolean;
}

/** The one button spec (44px high, 16px padding, 14px radius, 13px/800). */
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

export function Header({
  title,
  backHref,
  onBack,
  right,
}: {
  title: string;
  backHref?: string;
  onBack?: () => void;
  right?: ReactNode;
}) {
  return (
    <header className="header">
      {backHref ? (
        <Link href={backHref} className="icon-btn" aria-label="뒤로">
          ‹
        </Link>
      ) : onBack ? (
        <button type="button" className="icon-btn" aria-label="뒤로" onClick={onBack}>
          ‹
        </button>
      ) : null}
      <h1>{title}</h1>
      {right}
    </header>
  );
}

export function Brand() {
  return (
    <div className="brand">
      <img src="/logo-mark.png" alt="" width={28} height={28} />
      Blueprint
    </div>
  );
}

/**
 * Bottom sheet (or centered dialog) on the native <dialog>: focus is trapped,
 * Esc and a tap on the dimmed background close it.
 */
export function Sheet({
  open,
  onClose,
  title,
  dialog = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  dialog?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // The native close event also fires when we close the dialog ourselves;
  // only a close the user caused (Escape) should be reported.
  const wanted = useRef(open);

  useEffect(() => {
    wanted.current = open;
    const element = ref.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`sheet${dialog ? ' is-dialog' : ''}`}
      aria-labelledby={titleId}
      onClose={() => {
        if (wanted.current) onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      {open ? (
        <div className="stack-lg">
          <h2 id={titleId} className="title">
            {title}
          </h2>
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
  danger?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title} dialog>
      <p className="muted">{message}</p>
      {error ? <ErrorBanner message={error} /> : null}
      <div className="stack">
        <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          취소
        </Button>
      </div>
    </Sheet>
  );
}

/** Short feedback for save, copy and similar (about 1.4 seconds). */
export function useToast() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 1400);
    return () => window.clearTimeout(timer);
  }, [message]);
  const toast = message ? (
    <div className="toast" role="status">
      {message}
    </div>
  ) : null;
  return { toast, show: setMessage };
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
      <div className="skeleton" style={{ height: 44 }} />
      <div className="skeleton" style={{ height: 120 }} />
      <div className="skeleton" />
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
