import type { StartProvider } from './copy.js';
import type { StartDraftStore, StartViewer } from './device.js';

/**
 * Simple login (issue #13): Supabase Auth with PKCE. The person leaves for the
 * page of the company and comes back with a one-time code. Everything here is
 * the same on the web and in the app.
 */

/** The companies that can be switched on. Naver and Apple: docs/social-login-setup.md. */
export type SocialProvider = Extract<StartProvider, 'kakao' | 'google'>;
const KNOWN: readonly SocialProvider[] = ['kakao', 'google'];

/** Reads the build setting (`kakao,google`), in the order of the screen. */
export const socialProviders = (setting: string | undefined): readonly SocialProvider[] => {
  const on = (setting ?? '').split(',').map((name) => name.trim());
  return KNOWN.filter((provider) => on.includes(provider));
};

/**
 * What is asked of the company: the e-mail address and nothing else. Supabase
 * would also ask for the name and the picture; our notice says we do not.
 * Google shows its list of accounts, so on a shared device nobody is signed in
 * as the person before.
 */
const ASKS: Record<SocialProvider, Record<string, string>> = {
  kakao: { scope: 'account_email' },
  google: { scope: 'openid email', prompt: 'select_account' },
};

/** For `auth.signInWithOAuth`. */
export const socialLogin = (provider: SocialProvider, redirectTo: string) => ({
  provider,
  options: { redirectTo, queryParams: ASKS[provider] },
});

export type SocialProblem =
  /** The person went back or said no. */
  | 'stopped'
  /** The company has not checked the address: Supabase sent a mail to it. */
  | 'unconfirmed'
  | 'offline'
  /** No page of the company could be opened. */
  | 'blocked'
  | 'failed';

export type SocialReturn = { code: string } | { problem: SocialProblem } | null;

const decoded = (text: string) => {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch {
    return '';
  }
};
/** `a=1&b=2`. Both an https and a `blueprint://` address are read, so not with `URL`. */
const fields = (text: string) =>
  new Map(
    text.split('&').map((pair) => {
      const [name = '', ...value] = pair.split('=');
      return [decoded(name), decoded(value.join('='))] as const;
    }),
  );

/** What the address says that the person came back with. Null: nothing of a login. */
export function readSocialReturn(address: string): SocialReturn {
  const [before = '', hash = ''] = address.split('#');
  const query = fields(before.split('?')[1] ?? '');
  const behind = fields(hash);
  const read = (name: string) => query.get(name) || behind.get(name) || null;
  const error = read('error');
  const reason = read('error_code');
  if (error || reason || read('error_description')) {
    if (reason === 'provider_email_needs_verification') return { problem: 'unconfirmed' };
    // Supabase uses the same word for its own refusals, but gives those a code.
    return { problem: error === 'access_denied' && !reason ? 'stopped' : 'failed' };
  }
  const code = read('code');
  return code ? { code } : null;
}

/** Whose the words on this device are, noted before leaving for the company. */
export interface LeavingWords {
  /** Something is written: a line or a list. */
  any: boolean;
  /** Written or pressed in this visit. */
  mine: boolean;
  /** The address that an earlier visit typed them for. */
  leftBy: string | null;
  /** The address they were given to in this visit. */
  givenTo: string | null;
}

const same = (a: string | null, b: string | null) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * `theirs`: they go on for this account. `shown`: given to another address
 * before, so this person presses the button. `kept`: somebody else's, not shown.
 */
export function wordsOf(
  words: LeavingWords,
  viewer: NonNullable<StartViewer>,
): 'theirs' | 'shown' | 'kept' {
  if (words.leftBy !== null) return same(words.leftBy, viewer.email) ? 'theirs' : 'kept';
  return words.givenTo === null || same(words.givenTo, viewer.email) ? 'theirs' : 'shown';
}

/**
 * After coming back: only now is it known who signed in. The words go on by
 * themselves only for the one who wrote them; what was typed for another
 * account keeps its address, and nobody else sees it. The same rules as with
 * an e-mail address, which is known before.
 */
export async function giveWords(
  drafts: Pick<StartDraftStore, 'save'>,
  words: LeavingWords,
  viewer: NonNullable<StartViewer>,
): Promise<void> {
  const whose = wordsOf(words, viewer);
  if (!words.any || whose === 'kept') return;
  if (whose === 'shown') {
    await drafts.save({ email: null, pressed: false }, null);
    return;
  }
  const wrote = words.mine || words.leftBy !== null;
  await drafts.save(wrote ? {} : { pressed: false }, viewer);
}
