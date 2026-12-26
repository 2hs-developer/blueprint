import { describe, expect, it } from 'vitest';
import { loginPath, safeNextPath } from '../lib/paths';
import { applyTheme, readStoredTheme, storeTheme, THEME_STORAGE_KEY } from '../lib/theme';

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe('theme choice', () => {
  it('defaults to system and restores a saved choice', () => {
    expect(readStoredTheme(memoryStore())).toBe('system');
    expect(readStoredTheme(undefined)).toBe('system');
    expect(readStoredTheme(memoryStore({ [THEME_STORAGE_KEY]: 'neon' }))).toBe('system');
    const store = memoryStore();
    storeTheme(store, 'dark');
    expect(readStoredTheme(store)).toBe('dark');
  });

  it('survives blocked storage', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readStoredTheme(blocked)).toBe('system');
    expect(() => storeTheme(blocked, 'light')).not.toThrow();
  });

  it('applies light and dark as an attribute and system as none', () => {
    const root = { dataset: {} as Record<string, string | undefined> };
    applyTheme(root, 'dark');
    expect(root.dataset.theme).toBe('dark');
    applyTheme(root, 'system');
    expect('theme' in root.dataset).toBe(false);
  });
});

describe('return path after login', () => {
  it('accepts only same-site paths', () => {
    expect(safeNextPath('/settings')).toBe('/settings');
    expect(safeNextPath('/b/123?goal=4')).toBe('/b/123?goal=4');
    expect(safeNextPath('/b/123?goal=4#memo')).toBe('/b/123?goal=4#memo');
    expect(safeNextPath('/loginhelp')).toBe('/loginhelp');
    expect(safeNextPath('/a/../settings')).toBe('/settings');
    for (const bad of [
      null,
      '',
      'https://evil.example',
      '//evil.example',
      '/\\evil',
      '/\t/evil.example',
      '/\n/evil.example',
      '/\r/evil.example',
      '\t//evil.example',
      '/.//evil.example',
      '/x/..//evil.example',
      '/\u0000',
      '/login?next=/x',
      '/signup',
      '/login',
      '/auth/confirm',
    ]) {
      expect(safeNextPath(bad), String(bad)).toBe('/');
    }
  });

  it('builds the login link with the place to return to', () => {
    expect(loginPath()).toBe('/login');
    expect(loginPath('/settings')).toBe('/login?next=%2Fsettings');
    expect(loginPath('/settings', 'expired')).toBe('/login?next=%2Fsettings&reason=expired');
    expect(loginPath('https://evil.example')).toBe('/login');
  });
});
