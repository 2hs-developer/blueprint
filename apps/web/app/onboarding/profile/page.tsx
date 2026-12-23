'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAccount, useRequireUser } from '../../../components/account';
import { ProfileForm } from '../../../components/profile-form';
import { ErrorBanner, LoadingScreen } from '../../../components/ui';

/** S-08: shown once, right after the first login. Can be skipped. */
export default function OnboardingProfilePage() {
  const ready = useRequireUser({ allowWithoutProfile: true });
  const { profile, profileLoaded, profileError, reloadProfile } = useAccount();
  const router = useRouter();
  const alreadyDone = profileLoaded && !!profile?.onboarded_at;

  useEffect(() => {
    if (alreadyDone) router.replace('/');
  }, [alreadyDone, router]);

  if (profileError) {
    return (
      <main className="screen">
        <ErrorBanner message={profileError.message} onRetry={() => void reloadProfile()} />
      </main>
    );
  }
  if (!ready || !profileLoaded || alreadyDone) return <LoadingScreen />;
  return <ProfileForm mode="onboarding" />;
}
