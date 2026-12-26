import {
  colors,
  createAccountApi,
  resolveTheme,
  toAppError,
  type AccountApi,
  type AccountUser,
  type AppError,
  type ThemeColors,
  type ThemeName,
} from '@blueprint/client';
import { ThemeModeSchema, type Profile, type ThemeMode } from '@blueprint/shared-types';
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
import { AppState, useColorScheme } from 'react-native';
import { forgetPerson } from './flow/drafts';
import { secureStorage } from './lib/storage';
import { getSupabase } from './lib/supabase';

type Status = 'loading' | 'guest' | 'signed_in' | 'unconfigured';

const THEME_KEY = 'bp-theme';

interface AccountState {
  status: Status;
  user: AccountUser | null;
  profile: Profile | null;
  profileLoaded: boolean;
  profileError: AppError | null;
  /** True when the session ended without the user asking to sign out. */
  expired: boolean;
  api: AccountApi | null;
  themeMode: ThemeMode;
  themeName: ThemeName;
  colors: ThemeColors;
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
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system');
  const [leaving, setLeaving] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const signingOut = useRef(false);
  /** The newest profile read wins; signing out ends them all. */
  const profileRun = useRef(0);
  const themeSave = useRef<Promise<unknown>>(Promise.resolve());
  const systemDark = useColorScheme() === 'dark';

  const api = useMemo(() => {
    const client = getSupabase();
    return client ? createAccountApi(client) : null;
  }, []);

  const adoptTheme = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
    void secureStorage.setItem(THEME_KEY, mode).catch(() => undefined);
  }, []);

  const reloadProfile = useCallback(async () => {
    if (!api) return;
    profileRun.current += 1;
    const mine = profileRun.current;
    setProfileError(null);
    try {
      const loaded = await api.getProfile();
      if (mine !== profileRun.current) return;
      setProfileState(loaded);
      setProfileLoaded(true);
      // The saved choice wins over this device's, so the theme follows the account.
      if (loaded) adoptTheme(loaded.theme_mode);
    } catch (error) {
      if (mine === profileRun.current) setProfileError(toAppError(error));
    }
  }, [api, adoptTheme]);

  useEffect(() => {
    void secureStorage
      .getItem(THEME_KEY)
      .then((stored) => {
        const parsed = ThemeModeSchema.safeParse(stored);
        if (parsed.success) setThemeModeState(parsed.data);
      })
      .catch(() => undefined);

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
        profileRun.current += 1;
        setUser(null);
        setProfileState(null);
        setProfileLoaded(false);
        setStatus('guest');
        return;
      }
      const name = session.user.user_metadata?.name;
      setUser({
        id: session.user.id,
        email: session.user.email ?? '',
        name: typeof name === 'string' ? name : '',
      });
      setExpired(false);
      if (!signingOut.current) setLeaving(false);
      setDeleted(false);
      setStatus('signed_in');
    });

    // Refresh the session only while the app is in front.
    void client.auth.startAutoRefresh();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void client.auth.startAutoRefresh();
      else void client.auth.stopAutoRefresh();
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
      appState.remove();
    };
  }, [api]);

  const userId = user?.id;
  useEffect(() => {
    if (userId) void reloadProfile();
  }, [userId, reloadProfile]);

  const leave = useCallback(async (action: () => Promise<void>) => {
    signingOut.current = true;
    setLeaving(true);
    try {
      await action();
    } catch (error) {
      setLeaving(false);
      throw error;
    } finally {
      signingOut.current = false;
    }
  }, []);

  const themeName = resolveTheme(themeMode, systemDark);

  const value = useMemo<AccountState>(
    () => ({
      status,
      user,
      profile,
      profileLoaded,
      profileError,
      expired,
      api,
      themeMode,
      themeName,
      colors: colors[themeName],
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
          await api?.signOut();
          await forgetPerson();
        }),
      deleteAccount: () =>
        leave(async () => {
          await api?.deleteAccount(true);
          setDeleted(true);
          await forgetPerson();
        }),
    }),
    [
      status,
      user,
      profile,
      profileLoaded,
      profileError,
      expired,
      api,
      themeMode,
      themeName,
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

export function useColors(): ThemeColors {
  return useAccount().colors;
}
