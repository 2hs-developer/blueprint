import { useIsFocused, usePathname, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useAccount } from './account';
import { extra } from './lib/supabase';

export { safeNextPath } from './next-path';

/**
 * For screens that need a signed-in user. Sends guests to the login screen
 * (remembering where they were) and first-time users to profile onboarding.
 * Returns true once the screen may render its content.
 */
export function useRequireUser(options: { allowWithoutProfile?: boolean } = {}): boolean {
  const account = useAccount();
  const router = useRouter();
  const pathname = usePathname();
  // Screens below this one stay mounted: only the one in front sends away.
  const focused = useIsFocused();
  const needsOnboarding =
    account.status === 'signed_in' &&
    account.profileLoaded &&
    !account.profile?.onboarded_at &&
    !options.allowWithoutProfile;

  useEffect(() => {
    if (!focused) return;
    if (account.status === 'guest') {
      // Someone who chose to leave goes to the guest home, not to the login.
      if (account.leaving) router.dismissTo('/');
      else {
        router.replace({
          pathname: '/login',
          params: { next: pathname, ...(account.expired ? { reason: 'expired' } : {}) },
        });
      }
    } else if (needsOnboarding) {
      router.replace(extra.startFlow ? '/start' : '/onboarding/profile');
    }
  }, [
    focused,
    account.status,
    account.expired,
    account.leaving,
    needsOnboarding,
    pathname,
    router,
  ]);

  if (account.status !== 'signed_in') return false;
  if (options.allowWithoutProfile) return true;
  return account.profileLoaded ? !needsOnboarding : account.profileError !== null;
}
