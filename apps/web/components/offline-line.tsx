'use client';

import { COPY, describeNotice, deviceClock } from '@blueprint/client';
import { resolveNotice, useOfflineStatus } from '../lib/offline';
import { offlineLine } from '../lib/offline-rules';
import { LoadNotice } from './ui';

/**
 * One quiet line under the top bar: no connection and from when the plan is,
 * or changes that are still waiting. A conflict is told in the same place, one
 * at a time, until the person has answered it.
 */
export function OfflineLine({
  failed = false,
  onRetry,
}: {
  failed?: boolean;
  onRetry(): Promise<void>;
}) {
  const status = useOfflineStatus();
  const line = status && offlineLine(status, deviceClock());
  const notice = status?.notices[0];
  const text = notice && describeNotice(notice);
  if (failed && !line) return <LoadNotice failed onRetry={onRetry} />;
  return (
    <div role="status">
      {line ? <p className="caption">{line}</p> : null}
      {notice && text ? (
        <div className="notice-line">
          <p>{text.message}</p>
          {text.switch_label ? (
            <button
              type="button"
              className="link"
              onClick={() => void resolveNotice(notice.id, 'switch')}
            >
              {text.switch_label}
            </button>
          ) : null}
          <button
            type="button"
            className="link"
            onClick={() => void resolveNotice(notice.id, 'dismiss')}
          >
            {COPY.offline.gotIt}
          </button>
        </div>
      ) : null}
    </div>
  );
}
