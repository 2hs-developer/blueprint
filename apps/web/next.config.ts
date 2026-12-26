import { join } from 'node:path';
import type { NextConfig } from 'next';

// One .env at the repository root serves every app. On Vercel the values come
// from the project's environment variables instead.
try {
  process.loadEnvFile(join(process.cwd(), '..', '..', '.env'));
} catch {
  // No root .env (CI, Vercel): rely on real environment variables.
}

// Safe for every page: no script or style policy, so Next.js and the inline
// theme script in app/layout.tsx keep working.
const SECURITY_HEADERS = [
  // No other site may show this app inside a frame (clickjacking).
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  headers: async () => [{ source: '/:path*', headers: SECURITY_HEADERS }],
  // Only public values go to the browser. Never add the service role key here.
  env: {
    NEXT_PUBLIC_SUPABASE_URL:
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '',
    NEXT_PUBLIC_SUPABASE_ANON_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? '',
    NEXT_PUBLIC_AGENT_SERVER_URL: process.env.NEXT_PUBLIC_AGENT_SERVER_URL ?? '',
    // The new first flow; `1` turns it on. Only after make-plan is deployed.
    NEXT_PUBLIC_START_FLOW: process.env.NEXT_PUBLIC_START_FLOW ?? '',
    // Simple logins set up in Supabase, such as `kakao,google`. None: e-mail only.
    NEXT_PUBLIC_LOGIN_PROVIDERS: process.env.NEXT_PUBLIC_LOGIN_PROVIDERS ?? '',
  },
};

export default nextConfig;
