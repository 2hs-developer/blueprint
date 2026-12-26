import { describe, expect, it } from 'vitest';
import {
  START_DRAFT_KEY,
  createStartDraftStore,
  giveWords,
  legalNotices,
  readSocialReturn,
  signInWays,
  socialLogin,
  socialProviders,
  toAccountUser,
  type LeavingWords,
  type OfflineStorage,
} from '../src/index.js';

const BACK = 'https://app.example/auth/return';

describe('which simple logins are on', () => {
  it('is none without a setting, and only what can work', () => {
    expect(socialProviders(undefined)).toEqual([]);
    expect(socialProviders('')).toEqual([]);
    expect(socialProviders('naver,apple')).toEqual([]);
    expect(socialProviders('google, kakao')).toEqual(['kakao', 'google']);
  });

  it('asks for the address and not for a name or a picture', () => {
    const asked = (['kakao', 'google'] as const).map(
      (provider) => socialLogin(provider, BACK).options.queryParams.scope,
    );
    expect(asked).toEqual(['account_email', 'openid email']);
  });
});

describe('coming back', () => {
  it.each([
    ['?code=abc', { code: 'abc' }],
    ['', null],
    ['?error=access_denied&error_description=User+denied+access', { problem: 'stopped' }],
    ['#error=access_denied&sb=', { problem: 'stopped' }],
    [
      '?error=access_denied&error_code=provider_email_needs_verification',
      { problem: 'unconfirmed' },
    ],
    ['?error=access_denied&error_code=signup_disabled', { problem: 'failed' }],
    ['?error=server_error&error_code=unexpected_failure', { problem: 'failed' }],
    ['?error=invalid_request&error_code=bad_oauth_state&code=x', { problem: 'failed' }],
  ])('reads %s', (query, expected) => {
    expect(readSocialReturn(`${BACK}${query}`)).toEqual(expected);
  });

  it('reads the address of the app as well', () => {
    expect(readSocialReturn('blueprint://auth/return?code=abc')).toEqual({ code: 'abc' });
    expect(readSocialReturn('nonsense')).toBeNull();
  });
});

const ME = { id: 'me', email: 'me@example.com' };
const OTHER = { id: 'other', email: 'other@example.com' };
/** Two simple logins that came without an address. */
const NO_MAIL = { id: 'no-mail', email: '' };
const NO_MAIL_2 = { id: 'no-mail-2', email: '' };
const WORDS: LeavingWords = { any: true, mine: true, leftBy: null, givenTo: null };

function device() {
  const kept = new Map<string, string>();
  const storage: OfflineStorage = {
    getItem: async (key) => kept.get(key) ?? null,
    setItem: async (key, value) => void kept.set(key, value),
    removeItem: async (key) => void kept.delete(key),
    getAllKeys: async () => [...kept.keys()],
  };
  return { drafts: createStartDraftStore(storage), kept };
}
const typed = { line: '운동하고 싶어', pressed: true, way: 'line', january: 'm1' } as const;

describe('whose words they are after a simple login', () => {
  it('goes on by itself for the one who wrote them, with the 1 January choice', async () => {
    const { drafts } = device();
    await drafts.save(typed, null);
    await giveWords(drafts, WORDS, ME);
    expect(await drafts.read(ME)).toMatchObject({ state: 'own', draft: typed });
    expect(await drafts.read(OTHER)).toEqual({ state: 'other' });
    expect(await drafts.read(null)).toEqual({ state: 'other' });
  });

  it('tells two accounts without an address apart', async () => {
    const { drafts } = device();
    await drafts.save(typed, null);
    await giveWords(drafts, WORDS, NO_MAIL);
    expect(await drafts.read(NO_MAIL)).toMatchObject({ state: 'own', draft: typed });
    expect(await drafts.read(NO_MAIL_2)).toEqual({ state: 'other' });
    expect(await drafts.read(ME)).toEqual({ state: 'other' });
  });

  it('never takes an empty address for a match', async () => {
    const { drafts, kept } = device();
    await drafts.save({ ...typed, email: '' }, null);
    expect(kept.has(START_DRAFT_KEY)).toBe(true);
    expect(await drafts.read(NO_MAIL)).toEqual({ state: 'other' });
  });

  it('keeps what an earlier visit typed for another address', async () => {
    const { drafts } = device();
    await drafts.save({ ...typed, email: ME.email }, null);
    await giveWords(drafts, { ...WORDS, leftBy: ME.email }, OTHER);
    expect(await drafts.read(OTHER)).toEqual({ state: 'other' });
    await giveWords(drafts, { ...WORDS, leftBy: ME.email }, ME);
    expect(await drafts.read(ME)).toMatchObject({ state: 'own', draft: { pressed: true } });
  });

  it('shows, but does not send, words given to another address in this visit', async () => {
    const { drafts } = device();
    await drafts.save({ ...typed, email: ME.email }, null);
    await giveWords(drafts, { ...WORDS, givenTo: ME.email }, OTHER);
    expect(await drafts.read(OTHER)).toMatchObject({
      state: 'unclaimed',
      draft: { line: typed.line, pressed: false },
    });
  });

  it('does not send what somebody left here without a name', async () => {
    const { drafts } = device();
    await drafts.save(typed, null);
    await giveWords(drafts, { ...WORDS, mine: false }, ME);
    expect(await drafts.read(ME)).toMatchObject({ state: 'own', draft: { pressed: false } });
  });

  it('keeps nothing where nothing was written', async () => {
    const { drafts, kept } = device();
    await giveWords(drafts, { ...WORDS, any: false }, ME);
    expect(kept.size).toBe(0);
  });
});

describe('an account with a simple login', () => {
  const user = { id: 'u', email: 'me@example.com', user_metadata: {} };

  it('says how it signs in, and an e-mail account is as before', () => {
    const mail = toAccountUser({ ...user, app_metadata: { providers: ['email'] } });
    expect(mail).toEqual({ id: 'u', email: 'me@example.com', name: '' });
    expect(signInWays(mail)).toBeNull();
    const kakao = toAccountUser({ id: 'u', app_metadata: { providers: ['kakao'] } });
    expect(kakao.email).toBe('');
    expect(signInWays(kakao)).toBe('카카오 계정으로 로그인해요.');
    const both = toAccountUser({ ...user, app_metadata: { providers: ['email', 'google'] } });
    expect(signInWays(both)).toBe('이메일과 Google 계정으로 로그인할 수 있어요.');
  });

  it('is in the privacy text only when one is on', () => {
    const without = legalNotices('new').privacy.paragraphs;
    expect(without.join()).not.toContain('간편 로그인');
    const kakao = legalNotices('new', ['kakao']).privacy.paragraphs;
    expect(kakao).toHaveLength(without.length + 1);
    expect(kakao[2]).toContain('카카오로 로그인하면');
    expect(kakao[2]).not.toContain('Google');
    expect(kakao.filter((text) => !without.includes(text))).toHaveLength(1);
    expect(legalNotices('old', ['kakao'])).toBe(legalNotices('old'));
  });
});
