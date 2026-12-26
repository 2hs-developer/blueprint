import type { RecoveryProof } from '@blueprint/client';

export interface AuthLink {
  /** Set only for a password reset link; pass it to `AccountApi.openRecovery`. */
  recovery: RecoveryProof | null;
  /** The address without anything secret. Null when there was nothing to remove. */
  cleanUrl: string | null;
}

/**
 * Reads a link from an account email. It works in any browser, also when the
 * mail was requested in the app:
 *   - `#token_hash=...&type=recovery` from our own mail template;
 *   - `#access_token=...&type=recovery` from the default template.
 * Put `cleanUrl` in the address bar at once. A `code` is left to the Supabase
 * client, which removes it itself.
 */
export function readAuthLink(href: string): AuthLink {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const read = (name: string) => hash.get(name) ?? url.searchParams.get(name);
  const token_hash = read('token_hash');
  const access_token = read('access_token');
  const refresh_token = read('refresh_token');
  if (!token_hash && !access_token && !refresh_token) return { recovery: null, cleanUrl: null };

  let recovery: RecoveryProof | null = null;
  if (read('type') === 'recovery') {
    if (token_hash) recovery = { token_hash };
    else if (access_token && refresh_token) recovery = { access_token, refresh_token };
  }
  url.hash = '';
  for (const name of SECRET_PARAMS) url.searchParams.delete(name);
  return { recovery, cleanUrl: url.toString() };
}

const SECRET_PARAMS = [
  'token_hash',
  'type',
  'access_token',
  'refresh_token',
  'provider_token',
  'provider_refresh_token',
];
