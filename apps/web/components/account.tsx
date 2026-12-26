'use client';

import type { AppError } from '@blueprint/client';
import {
  createAccountApi,
  toAccountUser,
  toAppError,
  type AccountApi,
  type AccountUser,
  type StartViewer,
} from '@blueprint/client';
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
import {
  clearLeftovers,
  closeOffline,
  markLeaving,
  openOffline,
  readOfflineAccount,
  readSavedAccount,
  registerShell,
  saveAccount,
  wipeOffline,
} from '../lib/offline';
import { holdsLogin } from '../lib/offline-rules';
import { loginPath } from '../lib/paths';
import { leaveDevice, startSession } from '../lib/session';
import { START_FLOW, clearStartDraft } from '../lib/start-flow';
import { getSupabase } from '../lib/supabase';
import { applyTheme, readStoredTheme, storeTheme } from '../lib/theme';

type Status = 'loading' | 'guest' | 'signed_in' | 'unconfigured';

/** How long a start waits for the login before it uses what is on this device. */
const LOGIN_WAIT_MS = 3000;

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
  /** True once the user chose to leave (signed out or deleted the account). */
  leaving: boolean;
  /** True after the account was deleted in this visit: the guest home says so. */
  deleted: boolean;
  signOut(): Promise<void>;
  /** Deletes the account for good (issue #12). Throws and changes nothing on failure. */
  deleteAccount(): Promise<void>;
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
  const [leaving, setLeaving] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const userId = user?.id;
  const signingOut = useRef(false);
  /** The newest profile read wins; signing out ends them all. */
  const profileRun = useRef(0);
  const themeSave = useRef<Promise<unknown>>(Promise.resolve());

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
    profileRun.current += 1;
    const mine = profileRun.current;
    setProfileError(null);
    // What is on this device first: the plans must not wait for an answer.
    const saved = userId ? await readSavedAccount(userId) : null;
    if (mine !== profileRun.current) return;
    if (saved) {
      setProfileState((current) => (current?.user_id === userId ? current : saved.profile));
      setProfileLoaded(true);
    }
    try {
      const loaded = await api.getProfile();
      if (mine !== profileRun.current) return;
      setProfileState(loaded);
      setProfileLoaded(true);
      // The saved choice wins over this device's, so the theme follows the account.
      if (loaded) adoptTheme(loaded.theme_mode);
    } catch (error) {
      if (mine === profileRun.current && !saved) setProfileError(toAppError(error));
    }
  }, [api, userId, adoptTheme]);

  const showGuest = useCallback(() => {
    profileRun.current += 1;
    setUser(null);
    setProfileState(null);
    setProfileLoaded(false);
    setStatus('guest');
  }, []);

  useEffect(() => {
    setThemeModeState(readStoredTheme(window.localStorage));
    const client = getSupabase();
    if (!client || !api) {
      setStatus('unconfigured');
      return;
    }
    if (!holdsLogin(document.cookie)) void clearLeftovers();
    const signIn = (current: AccountUser) => {
      setUser(current);
      setStatus('signed_in');
    };
    const session = startSession({
      async getUser() {
        const { error } = await client.auth.getSession();
        if (error) throw error;
        return api.getUser();
      },
      // No connection, or a server that is down (5xx); not a login it refused.
      unreachable: (error) => (error as Error | null)?.name === 'AuthRetryableFetchError',
      /**
       * Without a connection an expired login cannot be renewed, so nobody says
       * who is signed in. The plans of the user this browser still holds a
       * login for can be shown; writing waits for the real login.
       */
      readSaved: readOfflineAccount,
      holdsLogin: () => holdsLogin(document.cookie),
      offline: !navigator.onLine,
      waitMs: LOGIN_WAIT_MS,
      onUser: signIn,
      onSaved(saved) {
        setProfileState(saved.profile);
        setProfileLoaded(true);
        signIn(saved.user);
      },
      onGuest: () => setStatus('guest'),
    });

    const { data } = client.auth.onAuthStateChange((event, login) => {
      // Keep this callback synchronous: Supabase holds a lock while it runs.
      if (!login && event !== 'SIGNED_OUT') return session.noLogin();
      if (event === 'SIGNED_OUT' || !login) {
        session.setKnown(false);
        // `leave` shows the guest screen, once this device is clean.
        if (signingOut.current) return;
        void closeOffline();
        setExpired(true);
        showGuest();
        return;
      }
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'USER_UPDATED') setRecovery(false);
      session.setKnown(true);
      signIn(toAccountUser(login.user));
      setExpired(false);
      if (!signingOut.current) setLeaving(false);
      setDeleted(false);
    });
    return () => {
      session.stop();
      data.subscription.unsubscribe();
    };
  }, [api, showGuest]);

  useEffect(() => {
    if (!userId) return;
    void registerShell();
    const read = () => void reloadProfile();
    void openOffline(userId).catch(() => undefined);
    read();
    window.addEventListener('online', read);
    return () => window.removeEventListener('online', read);
  }, [userId, reloadProfile]);

  // For the next start without a connection.
  useEffect(() => {
    if (user && profile?.user_id === user.id && profile.onboarded_at) {
      void saveAccount({ user, profile });
    }
  }, [user, profile]);

  const leave = useCallback(
    async (action: () => Promise<unknown>) => {
      signingOut.current = true;
      setLeaving(true);
      try {
        await leaveDevice({
          action,
          holdsLogin: () => holdsLogin(document.cookie),
          mark: () => markLeaving(true),
          unmark: () => markLeaving(false),
          wipe: async () => {
            // Also what was typed for a new plan: the next person must not see it.
            await clearStartDraft().catch(() => undefined);
            await wipeOffline();
          },
        });
        showGuest();
      } catch (error) {
        setLeaving(false);
        // The login was no longer valid and is gone, so is what was kept here.
        if (!holdsLogin(document.cookie)) {
          setExpired(true);
          showGuest();
        }
        throw error;
      } finally {
        signingOut.current = false;
      }
    },
    [showGuest],
  );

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
        if (!api || !user) return;
        // One after the other, so the choice made last is the one that stays.
        const save = themeSave.current.then(() => api.saveThemeMode(mode));
        themeSave.current = save.catch(() => undefined);
        await save;
      },
      setProfile(next) {
        setProfileState(next);
        setProfileLoaded(true);
      },
      reloadProfile,
      leaving,
      deleted,
      signOut: () =>
        leave(async () => {
          await api?.signOut().catch((error: unknown) => {
            // Without a connection the login is still gone from this device.
            if (holdsLogin(document.cookie)) throw error;
          });
        }),
      deleteAccount: () =>
        leave(async () => {
          await api?.deleteAccount(true);
          setDeleted(true);
        }),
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
      leaving,
      deleted,
      leave,
    ],
  );

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): AccountState {
  const value = useContext(AccountContext);
  if (!value) throw new Error('useAccount must be used inside AccountProvider');
  return value;
}

/** Who the words on this device are compared with; the same object while it is the same person. */
export function useViewer(): StartViewer {
  const { user } = useAccount();
  const { id = null, email = null } = user ?? {};
  return useMemo(() => (id ? { id, email } : null), [id, email]);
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
  // The new flow asks no questions; it records the agreement by itself.
  const needsOnboarding =
    !START_FLOW &&
    account.status === 'signed_in' &&
    account.profileLoaded &&
    !account.profile?.onboarded_at &&
    !options.allowWithoutProfile;

  useEffect(() => {
    if (account.status === 'guest') {
      // Someone who chose to leave goes to the guest home, not to the login.
      router.replace(
        account.leaving
          ? '/'
          : loginPath(pathname + window.location.search, account.expired ? 'expired' : undefined),
      );
    } else if (needsOnboarding) {
      router.replace('/onboarding/profile');
    }
  }, [account.status, account.expired, account.leaving, needsOnboarding, pathname, router]);

  if (account.status !== 'signed_in') return false;
  if (options.allowWithoutProfile) return true;
  return account.profileLoaded ? !needsOnboarding : account.profileError !== null;
}
