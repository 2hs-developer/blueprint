import { ThemeModeSchema, type ThemeMode } from '@blueprint/shared-types';

export const THEME_STORAGE_KEY = 'bp-theme';

interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The theme chosen on this device. Falls back to `system`. */
export function readStoredTheme(store: Store | undefined): ThemeMode {
  try {
    const parsed = ThemeModeSchema.safeParse(store?.getItem(THEME_STORAGE_KEY));
    return parsed.success ? parsed.data : 'system';
  } catch {
    return 'system';
  }
}

export function storeTheme(store: Store | undefined, mode: ThemeMode): void {
  try {
    store?.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Storage can be blocked (private mode); the theme still applies for this visit.
  }
}

/** `system` removes the attribute so the CSS media query decides. */
export function applyTheme(root: { dataset: Record<string, string | undefined> }, mode: ThemeMode) {
  if (mode === 'system') delete root.dataset.theme;
  else root.dataset.theme = mode;
}

/** Runs before first paint so a saved light/dark choice never flashes. */
export const themeBootScript = `try{var m=localStorage.getItem('${THEME_STORAGE_KEY}');if(m==='light'||m==='dark')document.documentElement.dataset.theme=m}catch(e){}`;
