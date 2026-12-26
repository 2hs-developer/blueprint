import { COPY, toAppError } from '@blueprint/client';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useAccount } from '../../../src/account';
import { useRequireUser } from '../../../src/guard';
import { useOnline } from '../../../src/lib/network';
import { ConfirmDialog, LoadingScreen, OfflineBanner, QuietNav, Screen } from '../../../src/screen';
import { AppButton, Bullets, Check, ErrorBanner, Lead } from '../../../src/ui';

/** S-11: what is lost, one check, the red button, one last question. */
export default function DeleteAccountScreen() {
  const ready = useRequireUser({ allowWithoutProfile: true });
  const { deleteAccount, user } = useAccount();
  const router = useRouter();
  const online = useOnline();
  const [confirmed, setConfirmed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!ready) return <LoadingScreen />;
  const lines = [
    ...COPY.deleteAccount.consequences,
    ...(user?.socials?.includes('google') ? [COPY.socialAccount.deleteGoogle] : []),
  ];

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await deleteAccount();
      // Nothing under it stays: "back" must not show what was there.
      if (router.canDismiss()) router.dismissAll();
      router.replace('/');
    } catch (cause) {
      const { code, message } = toAppError(cause);
      if (code === 'session_expired') {
        router.replace({ pathname: '/login', params: { reason: 'expired' } });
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
    <Screen
      nav={
        <QuietNav
          title={COPY.deleteAccount.link}
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
        />
      }
      footer={
        <>
          {error ? <ErrorBanner message={error} /> : null}
          <OfflineBanner />
          <Check label={COPY.deleteAccount.confirm} checked={confirmed} onChange={setConfirmed} />
          <AppButton
            label={COPY.deleteAccount.submit}
            variant="danger"
            disabled={!confirmed || !online}
            onPress={() => setAsking(true)}
          />
        </>
      }
      overlay={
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
      }
    >
      <Lead title={COPY.deleteAccount.title} help={COPY.deleteAccount.help} />
      <Bullets lines={lines.map((text) => ({ key: text, text }))} />
    </Screen>
  );
}
