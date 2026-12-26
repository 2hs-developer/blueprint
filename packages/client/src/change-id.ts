/**
 * An id for one change. Keep it with the change and send the same one again
 * after a lost reply: the server applies it once and repeats its first answer
 * (for at least 30 days). The same id with different contents is refused.
 *
 * Not a secret and only compared within one account, so Math.random is
 * enough; React Native has no `crypto.randomUUID`.
 */
export function newChangeId(): string {
  const hex = (length: number) =>
    Array.from({ length }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  const variant = '89ab'[Math.floor(Math.random() * 4)];
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${variant}${hex(3)}-${hex(12)}`;
}

export interface ChangeOptions {
  /** See `newChangeId`. Without it a repeated call may be applied again. */
  changeId?: string;
}

/** The argument is left out without an id, so such calls look as they always did. */
export const changeIdArg = (options: ChangeOptions): { p_change_id?: string } =>
  options.changeId === undefined ? {} : { p_change_id: options.changeId };
