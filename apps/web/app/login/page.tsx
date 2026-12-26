'use client';

import { isValidEmail, toAppError } from '@blueprint/client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useAccount } from '../../components/account';
import {
  Brand,
  Button,
  ErrorBanner,
  InfoBanner,
  LoadingScreen,
  OfflineBanner,
  SetupNeeded,
  TextField,
} from '../../components/ui';
import { AccountPage } from '../../components/start-flow/pages';
import { START_FLOW } from '../../lib/start-flow';
import { safeNextPath } from '../../lib/paths';

/** S-07L: one screen — brand line, email and password, one primary button. */
function LoginPage() {
  const { api, status } = useAccount();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [next, setNext] = useState('/');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setNext(safeNextPath(params.get('next')));
    if (params.get('reason') === 'expired') setNotice('로그인이 만료됐어요. 다시 로그인해 주세요.');
  }, []);

  useEffect(() => {
    if (status === 'signed_in') router.replace(next);
  }, [status, next, router]);

  if (status === 'unconfigured') return <SetupNeeded />;
  if (status === 'loading' || status === 'signed_in') return <LoadingScreen />;

  const emailError = touched && !isValidEmail(email) ? '이메일 주소를 다시 확인해 주세요.' : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (!api || !isValidEmail(email) || !password) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.signIn(email, password);
      // The effect above moves on once the session is in place.
    } catch (cause) {
      setError(toAppError(cause).message);
      setBusy(false);
    }
  }

  async function sendReset() {
    setTouched(true);
    setError(null);
    if (!api || !isValidEmail(email)) {
      setError('비밀번호를 다시 정하려면 먼저 이메일 주소를 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      await api.requestPasswordReset(email, `${window.location.origin}/auth/confirm?mode=recovery`);
      setNotice('비밀번호를 다시 정하는 링크를 메일로 보냈어요. 메일함을 확인해 주세요.');
    } catch (cause) {
      setError(toAppError(cause).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="screen">
      <Brand />
      <div className="stack">
        <h1 className="hero">
          생각을 구조로,
          <br />
          목표를 실행으로
        </h1>
        <p className="muted">Blueprint와 함께 이어가는 계획</p>
      </div>
      <OfflineBanner />
      {notice ? <InfoBanner>{notice}</InfoBanner> : null}

      <form className="stack" onSubmit={(event) => void submit(event)} noValidate>
        <TextField
          label="이메일"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          placeholder="name@example.com"
          value={email}
          error={emailError}
          onChange={(event) => setEmail(event.target.value)}
          onBlur={() => setTouched(true)}
        />
        <TextField
          label="비밀번호"
          type="password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error ? <ErrorBanner message={error} /> : null}
        <Button type="submit" busy={busy} disabled={!email || !password}>
          로그인
        </Button>
        {!email || !password ? (
          <p className="caption">이메일과 비밀번호를 입력하면 로그인할 수 있어요.</p>
        ) : null}
      </form>

      <div className="stack center">
        <button type="button" className="link" onClick={() => void sendReset()} disabled={busy}>
          비밀번호를 잊었어요
        </button>
        <p className="small muted">
          계정이 없나요?{' '}
          <Link className="link link-strong" href="/signup">
            회원가입
          </Link>
        </p>
        <Link className="link" href="/">
          둘러보기로 먼저 볼게요
        </Link>
      </div>

      <p className="caption center push-bottom">
        계속하면{' '}
        <Link className="link small" href="/terms">
          약관
        </Link>{' '}
        ·{' '}
        <Link className="link small" href="/privacy">
          개인정보처리방침
        </Link>
        에 동의한 것으로 봅니다.
      </p>
    </main>
  );
}

export default function Page() {
  return START_FLOW ? <AccountPage start="login" /> : <LoginPage />;
}
