// Supabase Edge Function (Deno): POST { confirm } -> { deleted: true, counts }.
// Deletes the caller's export files, rows and Auth user (issue #12, REQ-33).
// The service role key stays on the server; the user id comes from the
// verified login token only. Optional secrets: PRINT_EXPORTS_BUCKET, and
// KAKAO_ADMIN_KEY, needed as soon as people can sign in with Kakao (issue #13).
import { createClient } from '@supabase/supabase-js';
import { handleDeleteAccount, kakaoUnlink } from '../_shared/account.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') {
    return json(405, { error: { code: 'method_not_allowed', message: 'Use POST.' } });
  }

  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  });
  const bucket = Deno.env.get('PRINT_EXPORTS_BUCKET') ?? 'print-exports';
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data } = token ? await admin.auth.getUser(token) : { data: { user: null } };

  const result = await handleDeleteAccount(await request.json().catch(() => null), {
    userId: data.user?.id ?? null,
    exportPaths: async (userId) => {
      const found = await admin.rpc('account_export_paths', { p_user_id: userId });
      if (found.error) throw new Error(found.error.message);
      return (found.data ?? []) as string[];
    },
    removeFiles: async (paths) => {
      const removed = await admin.storage.from(bucket).remove(paths);
      if (removed.error) throw new Error(removed.error.message);
    },
    deleteData: async (userId) => {
      const deleted = await admin.rpc('account_delete_data', { p_user_id: userId });
      if (deleted.error) throw new Error(deleted.error.message);
      return (deleted.data ?? {}) as Record<string, number>;
    },
    unlink: kakaoUnlink(data.user?.identities, Deno.env.get('KAKAO_ADMIN_KEY')),
    deleteAuthUser: async (userId) => {
      const { error } = await admin.auth.admin.deleteUser(userId);
      // Already gone (an earlier attempt got this far): nothing left to do.
      if (error && error.status !== 404) throw new Error(error.message);
    },
    log: (message) => console.log(message),
  });
  return json(result.status, result.body);
});
