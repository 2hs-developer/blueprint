'use client';

import { useRouter } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { useAccount } from '../components/account';
import { GuestTour } from '../components/guest';
import { Home } from '../components/home';
import { ErrorBanner, LoadingScreen, SetupNeeded } from '../components/ui';

/** `/` — guests see the example board (S-07G); signed-in users see home (S-01). */
export default function RootPage() {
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
