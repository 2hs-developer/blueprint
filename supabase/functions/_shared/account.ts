import { DeleteAccountInputSchema, type DeleteAccountResult } from '@blueprint/shared-types';

export interface DeleteAccountDeps {
  /** The signed-in user the verified token belongs to, or null. */
  userId: string | null;
  /** Storage paths of the user's export files. */
  exportPaths(userId: string): Promise<string[]>;
  /** Removes files from Storage. Missing files are not an error. */
  removeFiles(paths: string[]): Promise<void>;
  /** Deletes every row the user owns in one transaction; rows removed by table. */
  deleteData(userId: string): Promise<Record<string, number>>;
  /**
   * Ends the connection at another company (Kakao asks for this when somebody
   * leaves). Absent when there is none, or no key for it.
   */
  unlink?(): Promise<void>;
  /** Deletes the Auth user. An already deleted user is not an error. */
  deleteAuthUser(userId: string): Promise<void>;
  /** Receives short diagnostics. Never the token or user content. */
  log?(message: string): void;
}

interface Identity {
  provider: string;
  id: string;
  identity_data?: Record<string, unknown>;
}

/**
 * How to end the connection of a Kakao account, or undefined without one or
 * without the admin key. https://developers.kakao.com/docs/ko/kakaologin/rest-api
 */
export function kakaoUnlink(
  identities: readonly Identity[] | undefined,
  adminKey: string | undefined,
  send: typeof fetch = fetch,
): (() => Promise<void>) | undefined {
  const kakao = identities?.find((identity) => identity.provider === 'kakao');
  if (!kakao || !adminKey) return undefined;
  const id = String(kakao.identity_data?.sub ?? kakao.id);
  return async () => {
    const response = await send('https://kapi.kakao.com/v1/user/unlink', {
      method: 'POST',
      headers: {
        Authorization: `KakaoAK ${adminKey}`,
        'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8',
      },
      body: new URLSearchParams({ target_id_type: 'user_id', target_id: id }).toString(),
      signal: AbortSignal.timeout(5_000),
    });
    // Only the status: the answer can hold the member number.
    if (!response.ok) throw new Error(`Kakao answered ${response.status}`);
  };
}

export interface DeleteAccountResponse {
  status: number;
  body: DeleteAccountResult | { error: { code: string; message: string } };
}

const failure = (status: number, code: string, message: string): DeleteAccountResponse => ({
  status,
  body: { error: { code, message } },
});

/**
 * Deletes the caller's account: export files, then all rows, then the link to
 * Kakao if there is one, then the Auth user. The user id comes only from the verified token, never from the body.
 *
 * Each step is safe to repeat, and the login stays valid until the last step
 * succeeds, so a failure anywhere is fixed by sending the same request again:
 * files and rows that are already gone are skipped.
 */
export async function handleDeleteAccount(
  body: unknown,
  deps: DeleteAccountDeps,
): Promise<DeleteAccountResponse> {
  if (!deps.userId) return failure(401, 'unauthorized', 'Sign in first.');
  if (!DeleteAccountInputSchema.safeParse(body).success) {
    return failure(400, 'confirmation_required', 'Send { confirm } with the agreed value.');
  }

  const userId = deps.userId;
  let step = 'files';
  try {
    // Files first: once the rows are gone nothing remembers where they were.
    const paths = await deps.exportPaths(userId);
    if (paths.length > 0) await deps.removeFiles(paths);
    step = 'data';
    const counts = await deps.deleteData(userId);
    // Their wish to leave counts more than the other company: a failure there
    // is written down and does not stop the deletion.
    await deps.unlink?.().catch((cause: unknown) => {
      deps.log?.(`unlink failed: ${cause instanceof Error ? cause.message : 'unknown error'}`);
    });
    step = 'auth';
    await deps.deleteAuthUser(userId);
    return { status: 200, body: { deleted: true, counts } };
  } catch (cause) {
    deps.log?.(
      `account deletion failed at ${step}: ${cause instanceof Error ? cause.message : 'unknown error'}`,
    );
    return failure(500, 'delete_failed', 'Could not finish. Send the request again.');
  }
}
