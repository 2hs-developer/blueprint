'use client';

import { COPY, toAppError } from '@blueprint/client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAccount, useRequireUser } from '../../../../components/account';
import {
  Button,
  ConfirmDialog,
  ErrorBanner,
  Header,
  LoadingScreen,
  useOnline,
} from '../../../../components/ui';
import { loginPath } from '../../../../lib/paths';

/** S-11: what is lost, one check, the red button, one last question. */
export default function DeleteAccountPage() {
  const ready = useRequireUser({ allowWithoutProfile: true });
  const { deleteAccount, user } = useAccount();
  const router = useRouter();
  const online = useOnline();
  const [confirmed, setConfirmed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!ready) return <LoadingScreen />;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await deleteAccount();
      router.replace('/');
    } catch (cause) {
      const { code, message } = toAppError(cause);
      if (code === 'session_expired') {
        router.replace(loginPath(undefined, 'expired'));
        return;
      }
      setError(
        code === 'unknown'
          ? `${COPY.deleteAccount.failed} 다시 시도해 주세요.`
          : `${COPY.deleteAccount.failed} ${message}`,
      );
      setBusy(false);
      setAsking(false);
    }
  }

  return (
    <main className="screen is-plain">
      <Header title={COPY.deleteAccount.link} quiet backHref="/settings" />
      <div className="lead">
        <h1 className="title">{COPY.deleteAccount.title}</h1>
        <p>{COPY.deleteAccount.help}</p>
      </div>
      <ul className="bullets">
        {COPY.deleteAccount.consequences.map((line) => (
          <li key={line}>{line}</li>
        ))}
        {user?.socials?.includes('google') ? <li>{COPY.socialAccount.deleteGoogle}</li> : null}
      </ul>
      <div className="bottom">
        {error ? <ErrorBanner message={error} /> : null}
        {online ? null : <ErrorBanner message="인터넷 연결이 필요해요." />}
        <label className="check">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          <span>{COPY.deleteAccount.confirm}</span>
        </label>
        <Button variant="danger" disabled={!confirmed || !online} onClick={() => setAsking(true)}>
          {COPY.deleteAccount.submit}
        </Button>
      </div>
      <ConfirmDialog
        open={asking}
        title={busy ? COPY.deleteAccount.working : COPY.deleteAccount.lastTitle}
        message={COPY.deleteAccount.lastHelp}
        confirmLabel={COPY.deleteAccount.submit}
        danger
        busy={busy}
        onConfirm={() => void submit()}
        onClose={() => setAsking(false)}
      />
    </main>
  );
}
