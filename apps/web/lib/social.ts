import { socialLogin, toAppError } from '@blueprint/client';
import { isOnline } from './offline';
import { writeTrip, type Trip } from './social-trip';
import { getSupabase } from './supabase';

/** Where a simple login comes back to. */
export const RETURN_PATH = '/auth/return';

/**
 * Leaves for the page of the company. The whole page goes there, so there is
 * no pop-up that a browser could block. Resolves with what went wrong here.
 */
export async function leaveFor(trip: Omit<Trip, 'at' | 'problem'>): Promise<Trip['problem']> {
  const client = getSupabase();
  if (!client) return 'failed';
  if (!isOnline()) return 'offline';
  writeTrip(trip);
  const back = `${window.location.origin}${RETURN_PATH}`;
  try {
    const { error } = await client.auth.signInWithOAuth(socialLogin(trip.provider, back));
    return error ? 'failed' : null;
  } catch (cause) {
    return toAppError(cause).code === 'offline' ? 'offline' : 'failed';
  }
}
