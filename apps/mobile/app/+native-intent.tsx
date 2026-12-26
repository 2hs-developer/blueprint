import { isSocialReturn } from '../src/flow/social';
import { social } from '../src/lib/social';

/**
 * The way back from a simple login is not a screen: the first flow, which is
 * still open, takes the address. Only when Android closed the app meanwhile
 * does the flow have to be opened again.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (!isSocialReturn(path)) return path;
  social.offer(path);
  return initial ? '/start' : null;
}
