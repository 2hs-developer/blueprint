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
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system');
  const signingOut = useRef(false);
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
    setProfileError(null);
    try {
      const loaded = await api.getProfile();
      setProfileState(loaded);
      setProfileLoaded(true);
      if (loaded) adoptTheme(loaded.theme_mode);
    } catch (error) {
      setProfileError(toAppError(error));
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
      api,
      themeMode,
      themeName,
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

export function useColors(): ThemeColors {
  return useAccount().colors;
}
