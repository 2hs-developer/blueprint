-- Blueprint — account deletion (issue #12, REQ-33)
--
-- One function removes every row a user owns in one transaction and reports
-- how many rows went from each table. Only the `delete-account` Edge Function
-- (service role) may call it, with the user id it read from the verified
-- login token; it deletes the Auth user right after. Users cannot call it.
--
-- Every table is tied to the user by a cascading foreign key, so deleting
-- the Auth user alone would also clear the data. The rows are deleted here
-- first, explicitly, so that (a) the data is gone even when the Auth step
-- fails and has to be retried, (b) the result says what was removed, and
-- (c) a new table without cleanup is caught by the tests.

-- Files of the user's print exports, to be removed from Storage before the
-- rows that name them are deleted.
create function public.account_export_paths(p_user_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(e.storage_path), '{}')
  from public.print_exports e
  where e.user_id = p_user_id and e.storage_path is not null;
$$;

revoke execute on function public.account_export_paths(uuid) from public, anon, authenticated;
grant execute on function public.account_export_paths(uuid) to service_role;

-- Deletes the user's rows, children first so each count is the real number
-- of rows removed. Safe to run again: a second run deletes nothing and
-- returns zeros.
create function public.account_delete_data(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_counts jsonb := '{}'::jsonb;
  v_n bigint;
begin
  if p_user_id is null then
    raise exception 'user_required' using errcode = '22023';
  end if;

  -- One deletion per user at a time.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 12));

  delete from public.progress_logs l
  using public.goal_nodes g
  where g.id = l.goal_node_id and g.user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('progress_logs', v_n);

  delete from public.reminders where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('reminders', v_n);

  delete from public.share_tokens where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('share_tokens', v_n);

  delete from public.print_exports where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('print_exports', v_n);

  delete from public.cells c
  using public.boards b
  where b.id = c.board_id and b.user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('cells', v_n);

  delete from public.goal_relations where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('goal_relations', v_n);

  delete from public.board_views where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('board_views', v_n);

  delete from public.goal_nodes where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('goal_nodes', v_n);

  delete from public.boards where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('boards', v_n);

  delete from public.mcp_tokens where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('mcp_tokens', v_n);

  delete from public.entitlements where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('entitlements', v_n);

  delete from public.ai_draft_requests where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('ai_draft_requests', v_n);

  delete from public.profiles where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('profiles', v_n);

  return v_counts;
end;
$$;

revoke execute on function public.account_delete_data(uuid) from public, anon, authenticated;
grant execute on function public.account_delete_data(uuid) to service_role;
