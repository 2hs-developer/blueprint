'use client';

import { COPY } from '@blueprint/client';
import { useEffect, useRef } from 'react';
import { goOffline } from '../lib/offline';
import { useToast } from './ui';

/**
 * Without a connection only the home and the boards open, from this device.
 * Other links would end on the browser's own error page, outside the app: they
 * stay here and say what to do instead.
 */
export function OfflineGuard() {
  const { toast, show, visible } = useToast();
  const layer = useRef<HTMLDivElement>(null);
  // The link may be in an open sheet: the top layer is the only place above it.
  useEffect(() => {
    if (visible) layer.current?.showPopover?.();
    else layer.current?.hidePopover?.();
  }, [visible]);
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (navigator.onLine || !(event.target instanceof Element)) return;
      const link = event.target.closest('a');
      if (!link?.href || link.origin !== window.location.origin) return;
      event.preventDefault();
      event.stopPropagation();
      if (!goOffline(link.href)) show(COPY.common.offline);
    };
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  }, [show]);
  return (
    <div ref={layer} popover="manual" className="toast-layer">
      {toast}
    </div>
  );
}
