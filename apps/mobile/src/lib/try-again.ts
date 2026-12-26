import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { isOnline, onOnlineChange } from './network';

/**
 * While `active`: runs again when the connection returns and when the app is
 * opened again. `everyMs`: also in between, as a request can fail while the
 * phone says it is connected.
 */
export function useTryAgain(active: boolean, run: () => void, everyMs?: number) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    if (!active) return;
    const again = () => latest.current();
    const stop = onOnlineChange(() => isOnline() && again());
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') again();
    });
    const timer = everyMs ? setInterval(again, everyMs) : undefined;
    return () => {
      stop();
      app.remove();
      clearInterval(timer);
    };
  }, [active, everyMs]);
}
