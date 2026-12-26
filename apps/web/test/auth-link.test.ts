import { describe, expect, it } from 'vitest';
import { readAuthLink } from '../app/auth/confirm/link';

describe('a link from an account email', () => {
  const PAGE = 'https://web.example/auth/confirm?mode=recovery';

  it('is read from either template and leaves nothing secret in the address', () => {
    expect(readAuthLink(`${PAGE}#token_hash=abc&type=recovery`)).toEqual({
      recovery: { token_hash: 'abc' },
      cleanUrl: PAGE,
    });
    expect(readAuthLink(`${PAGE}&token_hash=abc&type=recovery`)).toEqual({
      recovery: { token_hash: 'abc' },
      cleanUrl: PAGE,
    });
    expect(
      readAuthLink(
        `${PAGE}#access_token=a.b.c&expires_in=3600&refresh_token=r&token_type=bearer&type=recovery`,
      ),
    ).toEqual({ recovery: { access_token: 'a.b.c', refresh_token: 'r' }, cleanUrl: PAGE });
    // Another kind of link is cleaned, but does not ask for a new password.
    expect(
      readAuthLink('https://web.example/auth/confirm#access_token=a&refresh_token=r&type=signup'),
    ).toEqual({ recovery: null, cleanUrl: 'https://web.example/auth/confirm' });
    for (const other of [`${PAGE}&code=123`, `${PAGE}#error=access_denied`, PAGE]) {
      expect(readAuthLink(other)).toEqual({ recovery: null, cleanUrl: null });
    }
  });
});
