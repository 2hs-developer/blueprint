'use client';

import { isValidPassword, toAppError, type RecoveryProof } from '@blueprint/client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAccount } from '../../../components/account';
import {
  Brand,
  Button,
  ButtonLink,
  ErrorBanner,
  LoadingScreen,
  SetupNeeded,
  TextField,
} from '../../../components/ui';
import { ConfirmedPage } from '../../../components/start-flow/pages';
import { START_FLOW } from '../../../lib/start-flow';
import { readAuthLink } from './link';

type View = 'checking' | 'new_password' | 'confirmed' | 'expired';

/**
 * Landing page for links in account emails (email confirmation, password reset).
 * A password reset link works in any browser: what it carries is taken out of
 * the address at once and used when the new password is sent. For other links
 * the Supabase client signs the user in from the link when it can; when the
 * link was opened in another browser the email is still confirmed, so the user
 * is asked to log in.
 */
export default function AuthConfirmPage() {
  const { api, status, recovery: recoveryLink } = useAccount();
  const router = useRouter();
  const [view, setView] = useState<View>('checking');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** From a reset link, until it is used. */
  const proof = useRef<RecoveryProof | null>(null);
  /** This page was opened by a reset link: nothing else decides the view. */
  const byLink = useRef(false);

  // Read once: the address is cleaned while the page works.
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    const { search, hash } = window.location;
    setConfirming(!/recovery/.test(search + hash));
  }, []);

  useEffect(() => {
    const link = readAuthLink(window.location.href);
    if (link.cleanUrl) window.history.replaceState(window.history.state, '', link.cleanUrl);
    if (!link.recovery) return;
    proof.current = link.recovery;
    byLink.current = true;
    setView('new_password');
  }, []);

  useEffect(() => {
    if (byLink.current) return;
    if (status === 'loading' || status === 'unconfigured') return;
    const params = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const failed = params.get('error') ?? hash.get('error');
    const recovery = params.get('mode') === 'recovery' || recoveryLink;
    if (failed) setView('expired');
    else if (status === 'signed_in') {
      if (recovery) setView('new_password');
      else router.replace('/');
    } else setView(recovery ? 'expired' : 'confirmed');
  }, [status, recoveryLink, router]);

  if (status === 'unconfigured') return <SetupNeeded />;
  if (START_FLOW && confirming) return <ConfirmedPage />;
  if (view === 'checking') return <LoadingScreen />;

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    if (!api || !isValidPassword(password)) {
      setError('비밀번호는 8자 이상으로 정해 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (proof.current) {
        await api.openRecovery(proof.current);
        proof.current = null;
      }
      await api.updatePassword(password);
      router.replace('/');
    } catch (cause) {
      const failure = toAppError(cause);
      if (byLink.current && failure.code === 'session_expired') setView('expired');
      setError(failure.message);
      setBusy(false);
    }
  }

  return (
    <main className="screen">
      <Brand />
      {view === 'new_password' ? (
        <form className="stack-lg" onSubmit={(event) => void savePassword(event)} noValidate>
          <h1 className="title">새 비밀번호를 정해 주세요</h1>
          <TextField
            autoFocus
            label="새 비밀번호"
            type="password"
            autoComplete="new-password"
            placeholder="8자 이상"
            value={password}
            error={error}
            onChange={(event) => {
              setPassword(event.target.value);
              setError(null);
            }}
          />
          <Button type="submit" busy={busy} disabled={password.length === 0}>
            비밀번호 바꾸기
          </Button>
        </form>
      ) : view === 'confirmed' ? (
        <div className="stack-lg">
          <div className="stack">
            <h1 className="title">이메일 확인이 끝났어요</h1>
            <p className="muted">가입한 이메일과 비밀번호로 로그인해 주세요.</p>
          </div>
          <ButtonLink href="/login">로그인하기</ButtonLink>
        </div>
      ) : (
        <div className="stack-lg">
          <ErrorBanner message="링크가 만료되었어요. 로그인 화면에서 다시 요청해 주세요." />
          <ButtonLink href="/login">로그인 화면으로</ButtonLink>
        </div>
      )}
    </main>
  );
}
