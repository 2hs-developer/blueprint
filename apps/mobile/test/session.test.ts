import { describe, expect, it } from 'vitest';
import { findSession } from '../src/lib/session';

const user = { id: 'a' };
const stored = async () => true;
const nothing = async () => false;

describe('who is signed in when the app opens', () => {
  it('is the person whose login works', async () => {
    expect(await findSession(async () => user, stored)).toEqual({ kind: 'signed_in', user });
  });

  it('is nobody without a login on the device', async () => {
    expect(await findSession(async () => null, nothing)).toEqual({ kind: 'guest' });
  });

  it('is not a guest when the login cannot be renewed without a connection', async () => {
    const offline = async () => {
      throw new Error('Network request failed');
    };
    expect(await findSession(offline, stored)).toEqual({ kind: 'unreachable' });
  });

  it('is a guest once the server refused the login, which removes it', async () => {
    const refused = async () => {
      throw new Error('refresh_token_not_found');
    };
    expect(await findSession(refused, nothing)).toEqual({ kind: 'guest' });
  });
});
