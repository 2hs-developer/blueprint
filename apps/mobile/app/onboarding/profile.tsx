import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useAccount } from '../../src/account';
import { useRequireUser } from '../../src/guard';
import { ProfileForm } from '../../src/profile-form';
import { LoadingScreen, Screen } from '../../src/screen';
import { ErrorBanner } from '../../src/ui';

/** S-08: shown once, right after the first login. Can be skipped. */
export default function OnboardingProfileScreen() {
  const ready = useRequireUser({ allowWithoutProfile: true });
  const { profile, profileLoaded, profileError, reloadProfile } = useAccount();
  const router = useRouter();
  const alreadyDone = profileLoaded && !!profile?.onboarded_at;

  useEffect(() => {
    if (alreadyDone) router.replace('/');
  }, [alreadyDone, router]);

  if (profileError) {
    return (
      <Screen>
        <ErrorBanner message={profileError.message} onRetry={() => void reloadProfile()} />
      </Screen>
    );
  }
  if (!ready || !profileLoaded || alreadyDone) return <LoadingScreen />;
  return <ProfileForm mode="onboarding" />;
}
