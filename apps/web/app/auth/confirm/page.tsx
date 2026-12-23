'use client';

import { isValidPassword, toAppError } from '@blueprint/client';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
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

type View = 'checking' | 'new_password' | 'confirmed' | 'expired';

/**
 * Landing page for links in account emails (email confirmation, password reset).
 * The Supabase client signs the user in from the link when it can; when the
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

  useEffect(() => {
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
      await api.updatePassword(password);
      router.replace('/');
    } catch (cause) {
      setError(toAppError(cause).message);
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
