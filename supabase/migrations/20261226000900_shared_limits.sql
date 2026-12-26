-- Blueprint — shared limits (issues #3, #7, #8, #10)
--
--   1. progress_logs       the hourly limit (600 rows per user) holds for
--                          every history row, whichever function writes it
--   2. ai_claim_draft      the total across all users is counted on its own,
--                          without personal data
--   3. MCP / REST tools    requests and cell writes are counted per user
--   4. issue_mcp_token     the limit of 10 is counted one call at a time
--   5. account_delete_data also removes the request counts of 3
--
-- Every function keeps its name and its existing arguments, so the web app
-- and the MCP server deployed before this migration keep working.
--
-- New error code: too_many_cell_updates.

-- ---------------------------------------------------------------------------
-- 1. History rows. A repeat that moves no percentage writes no history, so a
--    new plan with 64 repeats does not use the limit up. Lock 25 is taken
--    after the goal's row lock, as update_progress does.
-- ---------------------------------------------------------------------------
create function app.progress_logs_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  select g.user_id into v_user_id from public.goal_nodes g where g.id = new.goal_node_id;
  if v_user_id is not null then
    perform app.assert_progress_quota(v_user_id);
  end if;
  return new;
end;
$$;

create trigger progress_logs_limit
  before insert on public.progress_logs
  for each row execute function app.progress_logs_limit();

-- A check always writes a history row: it is counted there, not twice.
create or replace function app.habit_checks_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.check_date > app.latest_check_date() then
    raise exception 'invalid_date: that day has not come yet, so it cannot be checked'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. AI drafts. ai_draft_requests is per user and goes with the account; the
--    total for everyone is only a number per hour. Hours older than 35 days
--    are removed, so p_window may be at most that long.
-- ---------------------------------------------------------------------------
create table app.ai_draft_totals (
  hour timestamptz primary key,
  used integer not null check (used >= 0)
);

alter table app.ai_draft_totals enable row level security;
revoke all on app.ai_draft_totals from public, anon, authenticated, service_role;

insert into app.ai_draft_totals (hour, used)
select date_trunc('hour', r.created_at), count(*)
from public.ai_draft_requests r
where r.created_at > now() - interval '35 days'
group by 1;

create or replace function public.ai_claim_draft(
  p_user_id uuid,
  p_limit integer default 10,
  p_window interval default interval '1 day',
  p_global_limit integer default 1000
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_used integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 8));
  select count(*) into v_used
  from public.ai_draft_requests r
  where r.user_id = p_user_id and r.created_at > now() - p_window;
  if v_used >= coalesce(p_limit, 10) then
    return false;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai_draft_global', 8));
  select coalesce(sum(t.used), 0) into v_used
  from app.ai_draft_totals t
  where t.hour >= date_trunc('hour', now() - p_window);
  if v_used >= coalesce(p_global_limit, 1000) then
    return false;
  end if;

  insert into public.ai_draft_requests (user_id) values (p_user_id);
  insert into app.ai_draft_totals as t (hour, used) values (date_trunc('hour', now()), 1)
  on conflict (hour) do update set used = t.used + 1;
  delete from app.ai_draft_totals t where t.hour < now() - interval '35 days';
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. MCP and REST. One row per user, with counts for the current minute and
--    hour (clock minutes and hours), so counting is one small write next to
--    the token lookup.
--
--      requests      120 a minute and 2000 an hour, all tokens together
--      cell writes   600 an hour through mcp_upsert_cell
-- ---------------------------------------------------------------------------
create table app.mcp_usage (
  user_id uuid primary key references auth.users (id) on delete cascade,
  minute_start timestamptz not null default '-infinity',
  minute_used integer not null default 0,
  hour_start timestamptz not null default '-infinity',
  hour_used integer not null default 0,
  cells_start timestamptz not null default '-infinity',
  cells_used integer not null default 0
);

alter table app.mcp_usage enable row level security;
revoke all on app.mcp_usage from public, anon, authenticated, service_role;

-- Counts p_calls requests. Null when they fit; otherwise nothing is counted
-- and the result is the number of seconds until it is worth trying again.
create function app.count_mcp_requests(p_user_id uuid, p_calls integer)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  c_minute constant integer := 120;
  c_hour constant integer := 2000;
  v_calls integer := greatest(coalesce(p_calls, 1), 1);
  v_minute timestamptz := date_trunc('minute', now());
  v_hour timestamptz := date_trunc('hour', now());
  v_usage app.mcp_usage;
  v_minute_used integer;
  v_hour_used integer;
begin
  insert into app.mcp_usage (user_id) values (p_user_id) on conflict (user_id) do nothing;
  select u.* into v_usage from app.mcp_usage u where u.user_id = p_user_id for update;
  v_minute_used := case when v_usage.minute_start = v_minute then v_usage.minute_used else 0 end;
  v_hour_used := case when v_usage.hour_start = v_hour then v_usage.hour_used else 0 end;

  -- Compared this way round, so no number can overflow.
  if v_calls > c_hour - v_hour_used then
    return ceil(extract(epoch from v_hour + interval '1 hour' - now()));
  end if;
  if v_calls > c_minute - v_minute_used then
    return ceil(extract(epoch from v_minute + interval '1 minute' - now()));
  end if;
  update app.mcp_usage u
  set minute_start = v_minute, minute_used = v_minute_used + v_calls,
      hour_start = v_hour, hour_used = v_hour_used + v_calls
  where u.user_id = p_user_id;
  return null;
end;
$$;

-- Replaced, not overloaded: two versions would make existing calls ambiguous.
-- The answer gains retry_after (seconds, or null); a caller that does not
-- know it reads the rest as before. p_calls is for one HTTP request that
-- carries several.
drop function public.mcp_authenticate(text);

create function public.mcp_authenticate(p_token_hash text, p_calls integer default 1)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token public.mcp_tokens;
begin
  update public.mcp_tokens t
  set last_used_at = now()
  where t.token_hash = p_token_hash
  returning t.* into v_token;
  if v_token.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'token_id', v_token.id, 'user_id', v_token.user_id, 'scopes', v_token.scopes,
    'retry_after', app.count_mcp_requests(v_token.user_id, p_calls)
  );
end;
$$;

revoke execute on function public.mcp_authenticate(text, integer) from public, anon, authenticated;
grant execute on function public.mcp_authenticate(text, integer) to service_role;

-- Same call as before plus the count. A refused write is not counted: it is
-- undone together with its count.
create or replace function public.mcp_upsert_cell(
  p_user_id uuid,
  p_board_id uuid,
  p_fields jsonb,
  p_cell_id uuid default null,
  p_level text default null,
  p_parent_id uuid default null,
  p_position_index integer default null
)
returns public.cells
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hour timestamptz := date_trunc('hour', now());
  v_used integer;
begin
  insert into app.mcp_usage as u (user_id, cells_start, cells_used) values (p_user_id, v_hour, 1)
  on conflict (user_id) do update
  set cells_start = v_hour,
      cells_used = case when u.cells_start = v_hour then u.cells_used else 0 end + 1
  returning u.cells_used into v_used;
  if v_used > 600 then
    raise exception 'too_many_cell_updates: too many cell changes in one hour (limit 600)'
      using errcode = '22023';
  end if;
  return app.upsert_cell(
    p_user_id, p_board_id, p_cell_id, p_level, p_parent_id, p_position_index, p_fields, 'ai_mcp'
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. MCP tokens: same body as 20261223000200 plus the lock.
-- ---------------------------------------------------------------------------
create or replace function app.issue_mcp_token(p_user_id uuid, p_label text, p_scopes text[])
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_label text := btrim(coalesce(p_label, ''));
  v_scopes text[] := coalesce(p_scopes, array['read', 'write']);
  -- Two random UUIDs: 244 random bits from the server's secure generator.
  v_token text := 'bp_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_id uuid;
  v_created_at timestamptz;
begin
  if p_user_id is null then
    raise exception 'not_authenticated: sign in first' using errcode = '28000';
  end if;
  if v_label = '' or char_length(v_label) > 100 then
    raise exception 'invalid_label: give the token a name of 1 to 100 characters'
      using errcode = '22023';
  end if;
  if cardinality(v_scopes) = 0 or not (v_scopes <@ array['read', 'write']) then
    raise exception 'invalid_scopes: use read and/or write' using errcode = '22023';
  end if;
  -- One new token per user at a time, so the count holds.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 28));
  if (select count(*) from public.mcp_tokens t where t.user_id = p_user_id) >= 10 then
    raise exception 'too_many_tokens: delete a token before making a new one (limit 10)'
      using errcode = '22023';
  end if;

  insert into public.mcp_tokens (user_id, label, token_hash, scopes)
  values (p_user_id, v_label, app.hash_token(v_token), v_scopes)
  returning id, created_at into v_id, v_created_at;

  return jsonb_build_object(
    'id', v_id, 'label', v_label, 'scopes', v_scopes, 'created_at', v_created_at,
    'token', v_token
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Account deletion: same body as 20261226000700 plus the request counts.
--    app.ai_draft_totals names nobody and stays.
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

  delete from app.mcp_usage where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('mcp_usage', v_n);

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
