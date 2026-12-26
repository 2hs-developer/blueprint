/** What is known about the login when the app opens. */
export type SessionFound<User> =
  | { kind: 'signed_in'; user: User }
  | { kind: 'guest' }
  /** There is a login on the device, but it could not be renewed: not a guest. */
  | { kind: 'unreachable' };

/**
 * Who is signed in. A login whose time is over needs the network to be renewed;
 * when that fails it stays on the device, so nobody is made a guest by it. A
 * login that the server refused is gone from the device by then.
 */
export async function findSession<User>(
  getUser: () => Promise<User | null>,
  hasStored: () => Promise<boolean>,
): Promise<SessionFound<User>> {
  try {
    const user = await getUser();
    if (user) return { kind: 'signed_in', user };
  } catch {
    // What is on the device decides.
  }
  return (await hasStored().catch(() => false)) ? { kind: 'unreachable' } : { kind: 'guest' };
}
