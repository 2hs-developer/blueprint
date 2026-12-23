import { join } from 'node:path';
import type { NextConfig } from 'next';

// One .env at the repository root serves every app. On Vercel the values come
// from the project's environment variables instead.
try {
  process.loadEnvFile(join(process.cwd(), '..', '..', '.env'));
} catch {
  // No root .env (CI, Vercel): rely on real environment variables.
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Only public values go to the browser. Never add the service role key here.
  env: {
    NEXT_PUBLIC_SUPABASE_URL:
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '',
    NEXT_PUBLIC_SUPABASE_ANON_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? '',
    NEXT_PUBLIC_AGENT_SERVER_URL: process.env.NEXT_PUBLIC_AGENT_SERVER_URL ?? '',
  },
};

export default nextConfig;
