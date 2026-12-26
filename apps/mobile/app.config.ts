import { join } from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

// One .env at the repository root serves every app (see .env.example).
try {
  process.loadEnvFile(join(__dirname, '..', '..', '.env'));
} catch {
  // No root .env: rely on real environment variables.
}

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name ?? 'Blueprint',
  slug: config.slug ?? 'blueprint',
  // Only public values go into the app. Never add the service role key here.
  extra: {
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '',
    supabaseAnonKey:
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? '',
    agentServerUrl: process.env.AGENT_SERVER_URL ?? '',
    webUrl: process.env.WEB_URL ?? '',
    // The first flow (docs/design/flows/1-start-build.md). Off until it is opened.
    startFlow: process.env.EXPO_PUBLIC_START_FLOW === 'on',
    // Simple logins set up in Supabase, such as `kakao,google`. None: e-mail only.
    loginProviders: process.env.EXPO_PUBLIC_LOGIN_PROVIDERS ?? '',
  },
});
