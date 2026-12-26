import {
  DEFAULT_PROFILE,
  DELETE_ACCOUNT_CONFIRMATION,
  DeleteAccountResultSchema,
  ProfileSchema,
  type Profile,
  type ThemeMode,
} from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { COPY } from '../copy.js';
import type { ProfileAnswers } from '../flows/onboarding.js';
import type { Consents } from '../flows/signup.js';
import { PROVIDER_NAMES } from '../start/copy.js';
import { socialProviders, type SocialProvider } from '../start/social.js';
import { AppError, toAppError } from './errors.js';

export const DELETE_ACCOUNT_FUNCTION = 'delete-account';

export interface AccountUser {
  id: string;
  /** Empty when a simple login came without one. */
  email: string;
  name: string;
  /** The simple logins of this account; left out when it has only a password. */
  socials?: readonly SocialProvider[];
  /** There is a password as well. */
  password?: boolean;
}

export interface McpTokenSummary {
  id: string;
  label: string;
  scopes: string[];
  last_used_at: string | null;
  created_at: string;
}

/** A newly made token. `token` is the raw value, shown once and never stored. */
export interface CreatedMcpToken extends McpTokenSummary {
  token: string;
}

/** What a password reset link carries: a one-time hash, or a short login. */
export type RecoveryProof =
  { token_hash: string } | { access_token: string; refresh_token: string };

export type SignUpResult =
  | { status: 'signed_in'; user: AccountUser }
  /** The account exists but the email must be confirmed first. */
  | { status: 'confirm_email' };

interface SignUpInput {
  email: string;
  password: string;
  /** Only the old sign-up asks for these two (D-59). Left out: not stored. */
  name?: string;
  consents?: Consents;
  /** Which text was agreed to (`TERMS_VERSION`); see `agreedAtSignUp`. */
  terms_version?: string;
  /** Where the confirmation link should land (web URL). */
  redirectTo?: string;
}

/** The signed-in person as the screens need them, from a Supabase user. */
export function toAccountUser(user: {
  id: string;
  email?: string | null;
  app_metadata?: { providers?: unknown; provider?: unknown } | null;
  user_metadata?: Record<string, unknown> | null;
}): AccountUser {
  const name = user.user_metadata?.name;
  const { providers, provider } = user.app_metadata ?? {};
  const ways = Array.isArray(providers) ? providers.map(String) : [String(provider ?? '')];
  const socials = socialProviders(ways.join(','));
  return {
    id: user.id,
    email: user.email ?? '',
    name: typeof name === 'string' ? name : '',
    ...(socials.length > 0 ? { socials, password: ways.includes('email') } : {}),
  };
}

/** How this account signs in, for the settings. Null: with a password only, as always. */
export const signInWays = ({ socials, password }: AccountUser): string | null =>
  socials?.length
    ? COPY.socialAccount.ways(
        socials.map((provider) => PROVIDER_NAMES[provider]),
        password === true,
      )
    : null;

/**
 * Maps a failed Edge Function call to an `AppError`. supabase-js reports the
 * HTTP status on `context` (the Response), not on the error itself.
 */
export function toFunctionError(error: unknown): AppError {
  const { name = '', context } = (error ?? {}) as {
    name?: string;
    context?: { status?: number };
  };
  if (name === 'FunctionsFetchError') return new AppError('offline');
  const status = context?.status;
  if (status === 401) return new AppError('session_expired');
  if (status === 400) return new AppError('invalid_input');
  if (status === 429) return new AppError('rate_limited');
  // 404 (not deployed), 5xx (could not finish) and relay errors: try again later.
  return name.startsWith('Functions') ? new AppError('unknown') : toAppError(error);
}

/**
 * Everything the account screens need from Supabase, shared by web and mobile.
 * Every method throws `AppError` with a message that is safe to show.
 */
export function createAccountApi(client: SupabaseClient) {
  async function currentUserId(): Promise<string> {
    const { data } = await client.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new AppError('session_expired');
    return id;
  }

  /**
   * Updates the user's profile row, creating it on first use. Not an upsert:
   * users may change only some columns, and an upsert would also update
   * user_id, which the database refuses.
   */
  async function writeProfile(values: Partial<Profile>): Promise<Profile> {
    const userId = await currentUserId();
    const updated = await client
      .from('profiles')
      .update(values)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();
    if (updated.error) throw toAppError(updated.error);
    if (updated.data) return ProfileSchema.parse(updated.data);
    const inserted = await client
      .from('profiles')
      .insert({ user_id: userId, ...values })
      .select('*')
      .single();
    if (inserted.error) throw toAppError(inserted.error);
    return ProfileSchema.parse(inserted.data);
  }

  return {
    async getUser(): Promise<AccountUser | null> {
      const { data, error } = await client.auth.getSession();
      if (error) throw toAppError(error);
      return data.session ? toAccountUser(data.session.user) : null;
    },

    async signIn(email: string, password: string): Promise<AccountUser> {
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error || !data.user) throw toAppError(error);
      return toAccountUser(data.user);
    },

    async signUp(input: SignUpInput): Promise<SignUpResult> {
      const { data, error } = await client.auth.signUp({
        email: input.email.trim(),
        password: input.password,
        options: {
          emailRedirectTo: input.redirectTo,
          data: {
            ...(input.name === undefined ? {} : { name: input.name.trim() }),
            terms_agreed_at: new Date().toISOString(),
            ...(input.terms_version === undefined ? {} : { terms_version: input.terms_version }),
            ...(input.consents ? { marketing_opt_in: input.consents.marketing } : {}),
          },
        },
      });
      if (error) throw toAppError(error);
      // With email confirmation on, an existing address comes back as a user without identities.
      if (data.user && data.user.identities && data.user.identities.length === 0) {
        throw new AppError('already_registered');
      }
      if (data.session && data.user) return { status: 'signed_in', user: toAccountUser(data.user) };
      return { status: 'confirm_email' };
    },

    async resendConfirmation(email: string, redirectTo?: string): Promise<void> {
      const { error } = await client.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: redirectTo },
      });
      if (error) throw toAppError(error);
    },

    async requestPasswordReset(email: string, redirectTo?: string): Promise<void> {
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo });
      if (error) throw toAppError(error);
    },

    /**
     * Signs in with what a password reset link carried, so that
     * `updatePassword` may follow. It uses the link up: call it once, when the
     * person sends the new password, not when the page opens (mail scanners
     * open links too). Throws `session_expired` when the link is not valid.
     */
    async openRecovery(proof: RecoveryProof): Promise<void> {
      const { error } =
        'token_hash' in proof
          ? await client.auth.verifyOtp({ token_hash: proof.token_hash, type: 'recovery' })
          : await client.auth.setSession(proof);
      if (!error) return;
      const failure = toAppError(error);
      if (failure.code === 'offline' || failure.code === 'rate_limited') throw failure;
      throw new AppError('session_expired');
    },

    async updatePassword(password: string): Promise<void> {
      const { error } = await client.auth.updateUser({ password });
      if (error) throw toAppError(error);
    },

    async signOut(): Promise<void> {
      // `local` clears this device even when the network is down.
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw toAppError(error);
    },

    /**
     * Deletes the account and all of its data on the server (S-11, REQ-33),
     * then clears the session on this device. Cannot be undone.
     *
     * `confirmed` must be true: pass the state of the confirmation checkbox.
     * When this throws, nothing is signed out and the same call can be made
     * again; the server skips whatever an earlier attempt already removed.
     * The one exception is `session_expired`: the login is no longer valid
     * (for example a previous attempt did finish), so the device is cleared.
     */
    async deleteAccount(confirmed: boolean): Promise<void> {
      if (confirmed !== true) throw new AppError('invalid_input');
      await currentUserId();
      // `local`: the server session is already gone with the account.
      const clearDevice = () => client.auth.signOut({ scope: 'local' }).catch(() => undefined);

      let response: { data: unknown; error: unknown };
      try {
        response = await client.functions.invoke(DELETE_ACCOUNT_FUNCTION, {
          body: { confirm: DELETE_ACCOUNT_CONFIRMATION },
        });
      } catch (cause) {
        throw toAppError(cause);
      }
      if (response.error) {
        const failure = toFunctionError(response.error);
        if (failure.code === 'session_expired') await clearDevice();
        throw failure;
      }
      if (!DeleteAccountResultSchema.safeParse(response.data).success) {
        throw new AppError('unknown');
      }
      await clearDevice();
    },

    /** Null until the user has finished or skipped onboarding. */
    async getProfile(): Promise<Profile | null> {
      const userId = await currentUserId();
      const { data, error } = await client
        .from('profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw toAppError(error);
      return data ? ProfileSchema.parse(data) : null;
    },

    /**
     * Saves onboarding answers (or the defaults when skipped) and marks
     * onboarding as done, so it is shown only once.
     */
    async saveProfile(answers: ProfileAnswers = DEFAULT_PROFILE): Promise<Profile> {
      return writeProfile({
        role: answers.role,
        planning_style: answers.planning_style,
        review_cadence: answers.review_cadence,
        onboarded_at: new Date().toISOString(),
      });
    },

    async saveThemeMode(mode: ThemeMode): Promise<void> {
      await writeProfile({ theme_mode: mode });
    },

    async listTokens(): Promise<McpTokenSummary[]> {
      const { data, error } = await client
        .from('mcp_tokens')
        .select('id, label, scopes, last_used_at, created_at')
        .order('created_at', { ascending: false });
      if (error) throw toAppError(error);
      return (data ?? []) as McpTokenSummary[];
    },

    /** The database makes the token and stores only its hash. */
    async createToken(
      label: string,
      scopes: string[] = ['read', 'write'],
    ): Promise<CreatedMcpToken> {
      const { data, error } = await client.rpc('create_mcp_token', {
        p_label: label.trim(),
        p_scopes: scopes,
      });
      if (error || !data) throw toAppError(error);
      return { last_used_at: null, ...(data as Omit<CreatedMcpToken, 'last_used_at'>) };
    },

    async revokeToken(id: string): Promise<void> {
      const { error } = await client.from('mcp_tokens').delete().eq('id', id);
      if (error) throw toAppError(error);
    },
  };
}

export type AccountApi = ReturnType<typeof createAccountApi>;
