import { describe, expect, it } from 'vitest';
import { safeNextPath } from '../src/next-path';

describe('return path after login', () => {
  it('keeps in-app paths', () => {
    expect(safeNextPath('/settings')).toBe('/settings');
    expect(safeNextPath('/b/123?goal=4')).toBe('/b/123?goal=4');
    expect(safeNextPath('/loginhelp')).toBe('/loginhelp');
  });

  it('refuses anything that could leave the app', () => {
    for (const bad of [
      undefined,
      '',
      'https://evil.example',
      '//evil.example',
      '/\\evil',
      '/\t/evil.example',
      '/\n/evil.example',
      '/.//evil.example',
      '/x/..//evil.example',
      '/login',
      '/login?next=/x',
      '/signup',
    ]) {
      expect(safeNextPath(bad), JSON.stringify(bad)).toBe('/');
    }
  });
});
