// A stand-in origin: the value is resolved the way a browser would resolve it,
// and anything that lands on another origin is refused.
const BASE = 'http://app.invalid';
// Control characters (browsers drop tab and newline while parsing) and backslashes
// (browsers read them as slashes).
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u001f\u007f\\]/;

function resolveInternalPath(value: string | null | undefined): URL | null {
  if (!value || UNSAFE_CHARS.test(value) || !value.startsWith('/') || value.startsWith('//')) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(value, BASE);
  } catch {
    return null;
  }
  // "/.//host" normalizes to the path "//host", which a browser reads as another site.
  if (url.origin !== BASE || url.pathname.startsWith('//')) return null;
  return url;
}

/** Only same-site paths may be used as a "return to" target after login. */
export function safeNextPath(value: string | null | undefined, fallback = '/'): string {
  const url = resolveInternalPath(value);
  if (!url) return fallback;
  const { pathname } = url;
  if (/^\/(login|signup)(\/|$)/.test(pathname) || pathname.startsWith('/auth/')) return fallback;
  return `${pathname}${url.search}${url.hash}`;
}

export function loginPath(next?: string, reason?: 'expired'): string {
  const params = new URLSearchParams();
  const target = safeNextPath(next, '');
  if (target && target !== '/') params.set('next', target);
  if (reason) params.set('reason', reason);
  const query = params.toString();
  return query ? `/login?${query}` : '/login';
}
