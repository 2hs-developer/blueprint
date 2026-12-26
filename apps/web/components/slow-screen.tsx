'use client';

import { goOffline } from '../lib/offline';
import { UnknownScreen } from './start-flow/unknown-screen';

/**
 * Nothing came for long. What is still on its way takes the place of this when
 * it arrives; a login that is being renewed only starts anew with the page.
 */
export function SlowScreen() {
  return (
    <UnknownScreen
      onRetry={() => {
        // Without a connection a reload would end on the browser's own page.
        if (navigator.onLine) window.location.reload();
        else goOffline(window.location.href);
      }}
    />
  );
}
