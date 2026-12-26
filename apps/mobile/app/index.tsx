import { Redirect, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useAccount } from '../src/account';
import { extra } from '../src/lib/supabase';
import { GuestTour } from '../src/guest';
import { Home } from '../src/home';
import { LoadingScreen, Screen, SetupNeeded } from '../src/screen';
import { Brand, ErrorBanner } from '../src/ui';

/** `/` — guests see the example board (S-07G); signed-in users see home (S-01). */
export default function RootScreen() {
  const account = useAccount();
  const router = useRouter();
  const needsOnboarding =
    account.status === 'signed_in' && account.profileLoaded && !account.profile?.onboarded_at;

  const toStart = !!extra.startFlow && (account.status === 'guest' || needsOnboarding);

  useEffect(() => {
    if (needsOnboarding && !toStart) router.replace('/onboarding/profile');
  }, [toStart, needsOnboarding, router]);

  if (account.status === 'unconfigured') return <SetupNeeded />;
  // Only once this screen is in front: under a link to another one it waits.
  if (toStart) return <Redirect href="/start" />;
  if (account.status === 'guest') return <GuestTour />;
  if (account.status === 'loading' || needsOnboarding) return <LoadingScreen />;
  if (!account.profileLoaded && !account.profileError) return <LoadingScreen />;

  if (account.profileError && !account.profileLoaded) {
    return (
      <Screen nav={<Brand />}>
        <ErrorBanner
          message={account.profileError.message}
          onRetry={() => void account.reloadProfile()}
        />
      </Screen>
    );
  }
  return <Home />;
}
