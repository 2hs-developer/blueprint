import type { OfflineStatus } from '@blueprint/client';
import { describe, expect, it } from 'vitest';
import {
  holdsLogin,
  offlineLine,
  opensOffline,
  retryDelay,
  sentInBackground,
} from '../lib/offline-rules';

const CLOCK = { today: '2027-03-15', utcOffsetMinutes: 540 };
const SAVED = '2027-03-15T03:00:00.000Z';
const status = (values: Partial<OfflineStatus> = {}): OfflineStatus => ({
  online: true,
  showing_saved_from: null,
  waiting: 0,
  sync: 'idle',
  sync_error: null,
  notices: [],
  data_version: 0,
  ...values,
});

describe('the offline line', () => {
  it('says nothing while a change is simply on its way', () => {
    expect(offlineLine(status(), CLOCK)).toBeNull();
    expect(offlineLine(status({ waiting: 1, sync: 'syncing' }), CLOCK)).toBeNull();
  });

  it('says since when, and that changes wait', () => {
    expect(offlineLine(status({ online: false, showing_saved_from: SAVED }), CLOCK)).toBe(
      '오프라인 · 마지막 동기화 12:00',
    );
    expect(offlineLine(status({ waiting: 2, sync: 'failed' }), CLOCK)).toBe('동기화 대기 2개');
  });

  it('reads the screen again after waiting changes were sent', () => {
    const syncing = status({ waiting: 1, sync: 'syncing' });
    expect(sentInBackground(syncing, status({ sync: 'done' }))).toBe(true);
    expect(sentInBackground(syncing, status({ waiting: 1, sync: 'failed' }))).toBe(false);
    expect(sentInBackground(status(), status())).toBe(false);
  });

  it('tries again less and less often', () => {
    expect([0, 1, 2, 20].map(retryDelay)).toEqual([15_000, 30_000, 60_000, 300_000]);
  });
});

describe('starting without a connection', () => {
  it('needs a login in this browser', () => {
    expect(holdsLogin('a=1; sb-abc-auth-token=base64-x')).toBe(true);
    expect(holdsLogin('sb-abc-auth-token.0=base64-x; sb-abc-auth-token.1=y')).toBe(true);
    expect(holdsLogin('sb-abc-auth-token=; a=1')).toBe(false);
    expect(holdsLogin('sb-abc-auth-token-code-verifier=x')).toBe(false);
    expect(holdsLogin('')).toBe(false);
  });

  it('opens the home and boards only', () => {
    expect(opensOffline('/')).toBe(true);
    expect(opensOffline('/b/700c2c03-c50f-4d00-bcc9-d489d6331e4b')).toBe(true);
    for (const path of ['/settings', '/b/x', '/auth/confirm', '/new']) {
      expect(opensOffline(path)).toBe(false);
    }
  });
});
