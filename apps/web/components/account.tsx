'use client';

import type { AppError } from '@blueprint/client';
import { createAccountApi, toAppError, type AccountApi, type AccountUser } from '@blueprint/client';
import type { Profile, ThemeMode } from '@blueprint/shared-types';
import { usePathname, useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { loginPath } from '../lib/paths';
import { getSupabase } from '../lib/supabase';
import { applyTheme, readStoredTheme, storeTheme } from '../lib/theme';

type Status = 'loading' | 'guest' | 'signed_in' | 'unconfigured';

interface AccountState {
  status: Status;
  user: AccountUser | null;
  /** Null when onboarding has not been done yet (or the profile is still loading). */
  profile: Profile | null;
  profileLoaded: boolean;
  profileError: AppError | null;
  /** True when the session ended without the user asking to sign out. */
  expired: boolean;
  /** True after the user arrived through a password reset link. */
  recovery: boolean;
  api: AccountApi | null;
  themeMode: ThemeMode;
  setThemeMode(mode: ThemeMode): Promise<void>;
  setProfile(profile: Profile): void;
  reloadProfile(): Promise<void>;
  signOut(): Promise<void>;
}

const AccountContext = createContext<AccountState | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<AccountUser | null>(null);
  const [profile, setProfileState] = useState<Profile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileError, setProfileError] = useState<AppError | null>(null);
  const [expired, setExpired] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system');
  const signingOut = useRef(false);

  const api = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const client = getSupabase();
    return client ? createAccountApi(client) : null;
  }, []);

  const adoptTheme = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
    storeTheme(window.localStorage, mode);
    applyTheme(document.documentElement, mode);
  }, []);

  const reloadProfile = useCallback(async () => {
    if (!api) return;
    setProfileError(null);
    try {
      const loaded = await api.getProfile();
      setProfileState(loaded);
      setProfileLoaded(true);
      // The saved choice wins over this device's, so the theme follows the account.
      if (loaded) adoptTheme(loaded.theme_mode);
    } catch (error) {
      setProfileError(toAppError(error));
    }
  }, [api, adoptTheme]);

  useEffect(() => {
    setThemeModeState(readStoredTheme(window.localStorage));
    const client = getSupabase();
    if (!client || !api) {
      setStatus('unconfigured');
      return;
    }
    let active = true;
    void api
      .getUser()
      .then((current) => {
        if (!active) return;
        setUser(current);
        setStatus(current ? 'signed_in' : 'guest');
      })
      .catch(() => active && setStatus('guest'));

    const { data } = client.auth.onAuthStateChange((event, session) => {
      // Keep this callback synchronous: Supabase holds a lock while it runs.
      if (event === 'SIGNED_OUT' || !session) {
        if (event === 'SIGNED_OUT' && !signingOut.current) setExpired(true);
        signingOut.current = false;
        setUser(null);
        setProfileState(null);
        setProfileLoaded(false);
        setStatus('guest');
        return;
      }
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'USER_UPDATED') setRecovery(false);
      const name = session.user.user_metadata?.name;
      setUser({
        id: session.user.id,
        email: session.user.email ?? '',
        name: typeof name === 'string' ? name : '',
      });
      setExpired(false);
      setStatus('signed_in');
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [api]);

  const userId = user?.id;
  useEffect(() => {
    if (userId) void reloadProfile();
  }, [userId, reloadProfile]);

  const value = useMemo<AccountState>(
    () => ({
      status,
      user,
      profile,
      profileLoaded,
      profileError,
      expired,
      recovery,
      api,
      themeMode,
      async setThemeMode(mode) {
        adoptTheme(mode);
        if (api && user) await api.saveThemeMode(mode);
      },
      setProfile(next) {
        setProfileState(next);
        setProfileLoaded(true);
      },
      reloadProfile,
      async signOut() {
        if (!api) return;
        signingOut.current = true;
        try {
          await api.signOut();
        } finally {
          signingOut.current = false;
        }
      },
    }),
    [
      status,
      user,
      profile,
      profileLoaded,
      profileError,
      expired,
      recovery,
      api,
      themeMode,
      adoptTheme,
      reloadProfile,
    ],
  );

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): AccountState {
  const value = useContext(AccountContext);
  if (!value) throw new Error('useAccount must be used inside AccountProvider');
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
      router.replace(loginPath(pathname, account.expired ? 'expired' : undefined));
    } else if (needsOnboarding) {
      router.replace('/onboarding/profile');
    }
  }, [account.status, account.expired, needsOnboarding, pathname, router]);

  if (account.status !== 'signed_in') return false;
  if (options.allowWithoutProfile) return true;
  return account.profileLoaded ? !needsOnboarding : account.profileError !== null;
}
