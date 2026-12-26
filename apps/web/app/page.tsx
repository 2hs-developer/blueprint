'use client';

import { COPY } from '@blueprint/client';
import { useRouter } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useAccount } from '../components/account';
import { GuestTour } from '../components/guest';
import { Home } from '../components/home';
import { Waiting } from '../components/plan/main';
import { GuestFlow } from '../components/start-flow/guest-flow';
import { ErrorBanner, LoadingScreen, SetupNeeded, useToast } from '../components/ui';
import { isOnline } from '../lib/offline';
import { START_FLOW, wantsPlan } from '../lib/start-flow';

/** `/` with the new flow: a guest writes the first line, a member sees today. */
function NewRoot() {
  const { status, user, recovery, deleted } = useAccount();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const email = user?.email ?? null;
  const { toast, show } = useToast();
  useEffect(() => {
    if (deleted) show(COPY.deleteAccount.done);
  }, [deleted, show]);

  useEffect(() => {
    if (recovery) return router.replace('/auth/confirm?mode=recovery');
    if (status !== 'signed_in') return setReady(false);
    let gone = false;
    // Pressed before signing in: the plan is made now, also next to another one.
    void wantsPlan({ email }).then((wants) => {
      if (gone) return;
      if (wants && isOnline()) router.replace('/new');
      else setReady(true);
    });
    return () => {
      gone = true;
    };
  }, [status, email, recovery, router]);

  if (status === 'unconfigured') return <SetupNeeded />;
  if (status === 'guest') {
    return (
      <>
        <GuestFlow />
        {toast}
      </>
    );
  }
  return ready ? <Home /> : <Waiting />;
}

export default function RootPage() {
  if (!START_FLOW) return <OldRoot />;
  return (
    <Suspense fallback={<Waiting />}>
      <NewRoot />
    </Suspense>
  );
}

/** `/` — guests see the example board (S-07G); signed-in users see home (S-01). */
function OldRoot() {
  const account = useAccount();
  const router = useRouter();
  const needsOnboarding =
    account.status === 'signed_in' && account.profileLoaded && !account.profile?.onboarded_at;

  useEffect(() => {
    // A password reset link lands here when no return address was given.
    if (account.recovery) router.replace('/auth/confirm?mode=recovery');
    else if (needsOnboarding) router.replace('/onboarding/profile');
  }, [account.recovery, needsOnboarding, router]);

  if (account.status === 'unconfigured') return <SetupNeeded />;
  if (account.status === 'guest') return <GuestTour />;
  if (account.status === 'loading' || needsOnboarding) return <LoadingScreen />;
  if (!account.profileLoaded && !account.profileError) return <LoadingScreen />;

  if (account.profileError) {
    return (
      <main className="screen">
        <ErrorBanner
          message={account.profileError.message}
          onRetry={() => void account.reloadProfile()}
        />
      </main>
    );
  }
  return (
    <Suspense fallback={<LoadingScreen />}>
      <Home />
    </Suspense>
  );
}
