import type { LeavingWords, SocialProblem, SocialProvider } from '@blueprint/client';

/**
 * A simple login leaves this page and comes back to a new one. What only the
 * page knew waits here: in this tab, so no other person or window reads it.
 */
export interface Trip {
  provider: SocialProvider;
  /** The screen it was pressed on. */
  step: 'join' | 'login';
  /** The address of that screen. */
  from: string;
  /** Where to go after signing in when nothing is written. */
  next: string;
  words: LeavingWords;
  /** Left out while away; null when it is over and nothing went wrong. */
  problem?: SocialProblem | null;
  at: number;
}

const KEY = 'blueprint.trip';
/** Supabase gives up on an unfinished login much sooner. */
const KEEP_MS = 30 * 60_000;

/** False when this browser keeps nothing: the login works, the words just wait. */
export function writeTrip(trip: Omit<Trip, 'at'>): boolean {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ ...trip, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

export function readTrip(): Trip | null {
  try {
    const trip = JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null') as Trip | null;
    return trip && Date.now() - trip.at < KEEP_MS ? trip : null;
  } catch {
    return null;
  }
}

export function endTrip(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
