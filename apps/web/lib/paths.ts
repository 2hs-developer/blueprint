/** Only same-site paths may be used as a "return to" target after login. */
export function safeNextPath(value: string | null | undefined, fallback = '/'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return fallback;
  }
  if (value.startsWith('/login') || value.startsWith('/signup') || value.startsWith('/auth/')) {
    return fallback;
  }
  return value;
}

export function loginPath(next?: string, reason?: 'expired'): string {
  const params = new URLSearchParams();
  const target = safeNextPath(next, '');
  if (target && target !== '/') params.set('next', target);
  if (reason) params.set('reason', reason);
  const query = params.toString();
  return query ? `/login?${query}` : '/login';
}
