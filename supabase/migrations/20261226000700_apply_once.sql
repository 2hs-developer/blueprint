-- Blueprint — a write is applied once, even when its reply is lost (issue #9)
--
-- A caller that got no answer cannot know whether its write arrived. It may
-- now send a unique change id with it and simply send the same call again: the
-- first call is applied, a repeat gets the first result and writes nothing.
--
--   1. app.applied_changes     what was applied, per user and change id
--   2. update_progress         optional p_change_id and p_expected_pct
--   3. set_habit_check         optional p_change_id
--   4. create_board            optional p_change_id
--   5. account_delete_data     also removes the records
--
-- Without the new arguments every function runs the same code as before. The
-- app.* write functions and the mcp_* entry points are not touched, so the
-- MCP / REST tools behave exactly as they did.
--
-- New error codes:
--   change_id_reused    this id was used for a different request
--   progress_conflict   the goal is not at p_expected_pct any more

-- ---------------------------------------------------------------------------
-- 1. The records. They live in the private schema: no API role can reach
--    them, not even to read their own. A record holds no titles or notes, only
--    a hash of the request and the few values the first answer had.
--
--    Kept for at least 30 days. There is no scheduled job: each new record
--    removes a few expired ones, of any user.
-- ---------------------------------------------------------------------------
create table app.applied_changes (
  user_id uuid not null references auth.users (id) on delete cascade,
  change_id uuid not null,
  request_hash bytea not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, change_id)
);

create index applied_changes_user_time on app.applied_changes (user_id, created_at);
create index applied_changes_time on app.applied_changes (created_at);

-- No policies: with row level security on, that means no access.
alter table app.applied_changes enable row level security;
revoke all on app.applied_changes from public, anon, authenticated, service_role;

create function app.request_hash(p_function text, p_args jsonb)
returns bytea
language sql
immutable
set search_path = ''
as $$
  select sha256(convert_to(p_function || p_args::text, 'UTF8'));
$$;

-- The result of the first call with this id, or null when there was none.
-- Call it before writing. It makes calls with an id take turns per user until
-- the transaction ends, so of two at once the second sees the first's record.
-- (The primary key is the backstop: a second record can never be committed.)
-- The lock is always taken before any row lock and has its own number, so it
-- cannot deadlock with the quota locks (21, 25) taken later.
create function app.applied_change(p_user_id uuid, p_change_id uuid, p_request_hash bytea)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_found app.applied_changes;
begin
  if p_user_id is null then
    raise exception 'not_authenticated: sign in first' using errcode = '28000';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 27));

  select a.* into v_found
  from app.applied_changes a
  where a.user_id = p_user_id and a.change_id = p_change_id;
  if v_found.change_id is not null then
    if v_found.request_hash <> p_request_hash then
      raise exception 'change_id_reused: this change id was used for a different request'
        using errcode = '22023';
    end if;
    return v_found.result;
  end if;

  -- Writes that change nothing leave no history row, so the history limit
  -- does not stop them from filling this table. Same limit, same code.
  if (
    select count(*) from app.applied_changes a
    where a.user_id = p_user_id and a.created_at > now() - interval '1 hour'
  ) >= 600 then
    raise exception
      'too_many_progress_updates: too many changes in one hour (limit 600); try again later'
      using errcode = '22023';
  end if;
  return null;
end;
$$;

-- Call it after writing, in the same transaction: both are kept or neither.
create function app.record_applied_change(
  p_user_id uuid,
  p_change_id uuid,
  p_request_hash bytea,
  p_result jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  insert into app.applied_changes (user_id, change_id, request_hash, result)
  values (p_user_id, p_change_id, p_request_hash, p_result);

  -- Skips rows another call is removing right now instead of waiting for it.
  delete from app.applied_changes a
  using (
    select old.user_id, old.change_id
    from app.applied_changes old
    where old.created_at < now() - interval '30 days'
    order by old.created_at
    limit 20
    for update skip locked
  ) expired
  where a.user_id = expired.user_id and a.change_id = expired.change_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. update_progress. Replaced, not overloaded: two versions would make
--    existing calls ambiguous.
--
--    p_expected_pct is a condition, not part of the change: a caller that was
--    refused may look again and send the same id with another expectation.
--    A repeat of an applied change is answered before the condition is checked.
--
--    A repeat returns the cell with the progress, status and time of the first
--    answer. When the goal was deleted since, it is cell_not_found.
-- ---------------------------------------------------------------------------
drop function public.update_progress(uuid, integer, text, text, text, boolean);

create function public.update_progress(
  p_cell_id uuid,
  p_progress_pct integer default null,
  p_status text default null,
  p_note text default null,
  p_source text default 'app',
  p_is_undo boolean default false,
  p_change_id uuid default null,
  p_expected_pct integer default null
)
returns public.cells
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_hash bytea;
  v_first jsonb;
  v_current integer;
  v_cell public.cells;
begin
  -- 'mcp' marks changes made by an AI agent; only the MCP server may use it.
  if p_source = 'mcp' then
    raise exception 'invalid_source: mcp is reserved for the MCP server' using errcode = '22023';
  end if;

  if p_change_id is not null then
    v_hash := app.request_hash('update_progress', jsonb_build_array(
      p_cell_id, p_progress_pct, p_status, p_note, p_source, coalesce(p_is_undo, false)
    ));
    v_first := app.applied_change(v_user_id, p_change_id, v_hash);
    if v_first is not null then
      select c.* into v_cell
      from public.cells c
      join public.goal_nodes g on g.id = c.goal_node_id
      where c.id = p_cell_id and g.user_id = v_user_id;
      if v_cell.id is null then
        raise exception 'cell_not_found: no such cell' using errcode = 'P0002';
      end if;
      return jsonb_populate_record(v_cell, v_first);
    end if;
  end if;

  if p_expected_pct is not null then
    -- Locks the goal, so the value cannot change between here and the write.
    select g.progress_pct into v_current
    from public.cells c
    join public.goal_nodes g on g.id = c.goal_node_id
    where c.id = p_cell_id and g.user_id = v_user_id
    for update of g;
    if v_current <> p_expected_pct then
      raise exception 'progress_conflict: the goal is at % percent, not %',
        v_current, p_expected_pct using errcode = '22023';
    end if;
  end if;

  v_cell := app.update_progress(
    v_user_id, p_cell_id, p_progress_pct, p_status, p_note, p_source, p_is_undo
  );

  if p_change_id is not null then
    perform app.record_applied_change(v_user_id, p_change_id, v_hash, jsonb_build_object(
      'progress_pct', v_cell.progress_pct, 'status', v_cell.status, 'updated_at', v_cell.updated_at
    ));
  end if;
  return v_cell;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. set_habit_check. Repeating a check already changed nothing. The id also
--    covers a repeat that arrives after the day was unchecked again.
-- ---------------------------------------------------------------------------
drop function public.set_habit_check(uuid, date, boolean, text);

create function public.set_habit_check(
  p_goal_id uuid,
  p_date date,
  p_checked boolean default true,
  p_source text default 'app',
  p_change_id uuid default null
)
returns public.goal_nodes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_hash bytea;
  v_first jsonb;
  v_goal public.goal_nodes;
begin
  if p_source = 'mcp' then
    raise exception 'invalid_source: mcp is reserved for the MCP server' using errcode = '22023';
  end if;

  if p_change_id is not null then
    v_hash := app.request_hash('set_habit_check', jsonb_build_array(
      p_goal_id, p_date, p_checked, p_source
    ));
    v_first := app.applied_change(v_user_id, p_change_id, v_hash);
    if v_first is not null then
      select g.* into v_goal
      from public.goal_nodes g
      where g.id = p_goal_id and g.user_id = v_user_id;
      if v_goal.id is null then
        raise exception 'goal_not_found: no such goal' using errcode = 'P0002';
      end if;
      return jsonb_populate_record(v_goal, v_first);
    end if;
  end if;

  v_goal := app.set_habit_check(v_user_id, p_goal_id, p_date, p_checked, p_source);

  if p_change_id is not null then
    perform app.record_applied_change(v_user_id, p_change_id, v_hash, jsonb_build_object(
      'progress_pct', v_goal.progress_pct, 'status', v_goal.status, 'updated_at', v_goal.updated_at
    ));
  end if;
  return v_goal;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. create_board. A repeat returns the id of the board already made, also
--    when that board was the last one allowed or was deleted since.
-- ---------------------------------------------------------------------------
drop function public.create_board(text, integer, text, jsonb, text);

create function public.create_board(
  p_title text,
  p_year integer,
  p_core_goal text,
  p_sub_goals jsonb default '[]'::jsonb,
  p_view_type text default null,
  p_change_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_hash bytea;
  v_first jsonb;
  v_board_id uuid;
begin
  if p_change_id is not null then
    v_hash := app.request_hash('create_board', jsonb_build_array(
      p_title, p_year, p_core_goal, coalesce(p_sub_goals, '[]'::jsonb),
      coalesce(p_view_type, 'mandalart')
    ));
    v_first := app.applied_change(v_user_id, p_change_id, v_hash);
    if v_first is not null then
      return (v_first ->> 'id')::uuid;
    end if;
  end if;

  v_board_id := app.create_board(v_user_id, p_title, p_year, p_core_goal, p_sub_goals, 'user');
  -- The board starts with its mandalart view; another choice joins it as the
  -- default. A refused type undoes the whole call.
  if p_view_type is not null then
    perform app.set_default_view(v_user_id, v_board_id, p_view_type);
  end if;

  if p_change_id is not null then
    perform app.record_applied_change(
      v_user_id, p_change_id, v_hash, jsonb_build_object('id', v_board_id)
    );
  end if;
  return v_board_id;
end;
$$;

revoke execute on function
  public.update_progress(uuid, integer, text, text, text, boolean, uuid, integer),
  public.set_habit_check(uuid, date, boolean, text, uuid),
  public.create_board(text, integer, text, jsonb, text, uuid)
from public, anon;
grant execute on function
  public.update_progress(uuid, integer, text, text, text, boolean, uuid, integer),
  public.set_habit_check(uuid, date, boolean, text, uuid),
  public.create_board(text, integer, text, jsonb, text, uuid)
to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Account deletion: same body as 20261226000400 plus the records.
-- ---------------------------------------------------------------------------
create or replace function public.account_delete_data(p_user_id uuid)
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

  delete from public.habit_checks where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('habit_checks', v_n);

  delete from public.goal_repeat_rules where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('goal_repeat_rules', v_n);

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

  delete from app.applied_changes where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('applied_changes', v_n);

  delete from public.profiles where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('profiles', v_n);

  return v_counts;
end;
$$;

revoke execute on function public.account_delete_data(uuid) from public, anon, authenticated;
grant execute on function public.account_delete_data(uuid) to service_role;

-- New functions are executable by everyone by default. Close that again.
revoke execute on all functions in schema app from public;
