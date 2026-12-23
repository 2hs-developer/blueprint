import { usePathname, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useAccount } from './account';

/** Only in-app paths may be used as a "return to" target after login. */
export function safeNextPath(value: string | undefined, fallback = '/'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return fallback;
  if (value.startsWith('/login') || value.startsWith('/signup')) return fallback;
  return value;
}

/**
 * For screens that need a signed-in user. Sends guests to the login screen
 * (remembering where they were) and first-time users to profile onboarding.
 * Returns true once the screen may render its content.
 */
export function useRequireUser(options: { allowWithoutProfile?: boolean } = {}): boolean {
  const account = useAccount();
  const router = useRouter();
  const pathname = usePathname();
  const needsOnboarding =
    account.status === 'signed_in' &&
    account.profileLoaded &&
    !account.profile?.onboarded_at &&
    !options.allowWithoutProfile;

  useEffect(() => {
    if (account.status === 'guest') {
      router.replace({
        pathname: '/login',
        params: { next: pathname, ...(account.expired ? { reason: 'expired' } : {}) },
      });
    } else if (needsOnboarding) {
      router.replace('/onboarding/profile');
    }
  }, [account.status, account.expired, needsOnboarding, pathname, router]);

  if (account.status !== 'signed_in') return false;
  if (options.allowWithoutProfile) return true;
  return account.profileLoaded ? !needsOnboarding : account.profileError !== null;
}
