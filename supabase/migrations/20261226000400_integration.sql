-- Blueprint — integration fixes (review of account deletion, habits, limits
-- and the home's today list, 2026-12-26)
--
--   1. progress_logs.is_undo        marks a change that takes another one back
--   2. progress write limit         600 history rows per user and hour
--                                   (too_many_progress_updates)
--   3. update_progress              one function again: habit lock, limit,
--                                   optional p_is_undo (default false)
--   4. habits                       no check for a date that has not begun
--                                   anywhere yet; a habit runs 5 years at
--                                   most; a changed plan period recalculates
--                                   the board's habits
--   5. duplicate_board              copies the repeat rule in force
--   6. account_delete_data          also removes habit checks and rules
--   7. goal_last_progress_logs      the home's bounded read of history
--
-- Error messages start with a stable code, like the other write functions.

-- ---------------------------------------------------------------------------
-- 1. Undo flag. Nullable with a default, so rows written before this
--    migration and clients that do not know the column keep working.
-- ---------------------------------------------------------------------------
alter table public.progress_logs add column is_undo boolean default false;

-- ---------------------------------------------------------------------------
-- 2. One account must not be able to fill progress_logs. Counts the history
--    rows the user wrote in the last hour, whichever function wrote them.
-- ---------------------------------------------------------------------------
create function app.assert_progress_quota(p_user_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- One progress write per user at a time, so parallel calls cannot all pass.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 25));
  if (
    select count(*)
    from public.goal_nodes g
    join public.progress_logs l on l.goal_node_id = g.id
    where g.user_id = p_user_id and l.logged_at > now() - interval '1 hour'
  ) >= 600 then
    raise exception
      'too_many_progress_updates: too many progress changes in one hour (limit 600); try again later'
      using errcode = '22023';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. update_progress. Replaces the habit wrapper and update_progress_direct
--    of 20261226000100 by one function with the same rules (PRD 4.4-6) plus
--    the limit and the undo flag. Callers that pass six arguments
--    (public.mcp_update_progress, tests) resolve to it through the default.
-- ---------------------------------------------------------------------------
drop function app.update_progress(uuid, uuid, integer, text, text, text);
drop function app.update_progress_direct(uuid, uuid, integer, text, text, text);

create function app.update_progress(
  p_user_id uuid,
  p_cell_id uuid,
  p_progress_pct integer,
  p_status text,
  p_note text,
  p_source text,
  p_is_undo boolean default false
)
returns public.cells
language plpgsql
set search_path = ''
as $$
declare
  v_cell public.cells;
  v_goal public.goal_nodes;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_pct integer;
  v_status text;
begin
  if p_user_id is null then
    raise exception 'not_authenticated: sign in first' using errcode = '28000';
  end if;
  if p_progress_pct is null and p_status is null then
    raise exception 'progress_required: give progress_pct or status' using errcode = '22023';
  end if;
  if p_progress_pct is not null and p_progress_pct not between 0 and 100 then
    raise exception 'invalid_progress: use 0 to 100' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('todo', 'in_progress', 'done') then
    raise exception 'invalid_status: %', p_status using errcode = '22023';
  end if;
  if p_source is null or p_source not in ('app', 'web', 'widget', 'mcp') then
    raise exception 'invalid_source: %', p_source using errcode = '22023';
  end if;

  select c.* into v_cell from public.cells c where c.id = p_cell_id;
  select g.* into v_goal from public.goal_nodes g
  where g.id = v_cell.goal_node_id and g.user_id = p_user_id
  for update;
  if v_goal.id is null then
    raise exception 'cell_not_found: no such cell' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.goal_nodes c where c.parent_goal_id = v_goal.id) then
    raise exception 'derived_progress_locked: this goal is calculated from the goals under it'
      using errcode = '22023';
  end if;
  -- A habit's value is never typed in, by the apps or by an AI agent.
  if exists (select 1 from public.goal_repeat_rules r where r.goal_node_id = v_goal.id) then
    raise exception
      'habit_progress_locked: this goal is a repeating habit. Its progress is calculated from the daily checks the user makes in the app, so it cannot be set here and no tool can check a day yet. Leave it unchanged and tell the user to check it off in the app.'
      using errcode = '22023';
  end if;
  perform app.assert_progress_quota(p_user_id);

  if p_status = 'done' then
    v_status := 'done';
    v_pct := 100;
  elsif p_status = 'todo' then
    v_status := 'todo';
    v_pct := 0;
  elsif p_status = 'in_progress' then
    if p_progress_pct = 100 then
      v_status := 'done';
      v_pct := 100;
    else
      v_status := 'in_progress';
      v_pct := coalesce(p_progress_pct, least(v_goal.progress_pct, 99));
    end if;
  elsif p_progress_pct = 100 then
    v_status := 'done';
    v_pct := 100;
  elsif p_progress_pct > 0 then
    v_status := 'in_progress';
    v_pct := p_progress_pct;
  else
    v_status := case when v_goal.status = 'in_progress' then 'in_progress' else 'todo' end;
    v_pct := 0;
  end if;

  update public.goal_nodes g
  set progress_pct = v_pct,
      status = v_status,
      updated_by = case when p_source = 'mcp' then 'ai_mcp' else 'user' end
  where g.id = v_goal.id;
  perform app.sync_cell(v_goal.id);

  -- PRD 4.4-7: log direct input only; a note alone is worth keeping too.
  if v_pct <> v_goal.progress_pct or v_note is not null then
    insert into public.progress_logs (
      cell_id, goal_node_id, delta_note, previous_pct, new_pct, source, is_undo
    )
    values (
      v_cell.id, v_goal.id, v_note, v_goal.progress_pct, v_pct, p_source,
      coalesce(p_is_undo, false)
    );
  end if;

  perform app.refresh_progress_upwards(v_goal.parent_goal_id);

  select c.* into v_cell from public.cells c where c.id = p_cell_id;
  return v_cell;
end;
$$;

-- The apps' entry point gains the optional flag. Calls that do not name it
-- behave as before. (The MCP entry point is unchanged: agents cannot undo.)
drop function public.update_progress(uuid, integer, text, text, text);

create function public.update_progress(
  p_cell_id uuid,
  p_progress_pct integer default null,
  p_status text default null,
  p_note text default null,
  p_source text default 'app',
  p_is_undo boolean default false
)
returns public.cells
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 'mcp' marks changes made by an AI agent; only the MCP server may use it.
  if p_source = 'mcp' then
    raise exception 'invalid_source: mcp is reserved for the MCP server' using errcode = '22023';
  end if;
  return app.update_progress(
    (select auth.uid()), p_cell_id, p_progress_pct, p_status, p_note, p_source, p_is_undo
  );
end;
$$;

revoke execute on function public.update_progress(uuid, integer, text, text, text, boolean)
  from public, anon;
grant execute on function public.update_progress(uuid, integer, text, text, text, boolean)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Habits
-- ---------------------------------------------------------------------------

-- The latest calendar date that has begun anywhere on Earth (UTC+14). Dates
-- still come from the client; this is only the upper bound for a check.
create function app.latest_check_date()
returns date
language sql
stable
set search_path = ''
as $$
  select ((now() at time zone 'utc') + interval '14 hours')::date;
$$;

-- Runs for every new check, whichever function writes it.
create function app.habit_checks_guard()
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
  -- Every check writes a history row, so it counts against the same limit.
  perform app.assert_progress_quota(new.user_id);
  return new;
end;
$$;

create trigger habit_checks_guard
  before insert on public.habit_checks
  for each row execute function app.habit_checks_guard();

-- Same body as 20261226000100 plus the length check. It runs before the
-- occurrences are counted, so a rule dated centuries back is refused before
-- it can make the count expensive.
create or replace function app.refresh_habit_progress(p_goal_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_board_id uuid;
  v_start date;
  v_pct integer;
  v_status text;
  v_parent_id uuid;
begin
  select g.board_id, min(r.effective_from) into v_board_id, v_start
  from public.goal_nodes g
  join public.goal_repeat_rules r on r.goal_node_id = g.id
  where g.id = p_goal_id
  group by g.board_id;
  if v_start is null then
    return;
  end if;
  if app.habit_period_end(v_board_id, v_start) >= (v_start + interval '5 years')::date then
    raise exception
      'habit_span_too_long: a habit can run for 5 years at most, from the date its rule starts to the end of the plan; choose a later start date or an earlier end for the plan'
      using errcode = '22023';
  end if;
  select app.habit_progress_pct(c.done, c.planned) into v_pct from app.habit_counts(p_goal_id) c;
  v_status := case
    when v_pct >= 100 then 'done'
    when v_pct <= 0 then 'todo'
    else 'in_progress'
  end;
  update public.goal_nodes g
  set progress_pct = v_pct, status = v_status
  where g.id = p_goal_id and (g.progress_pct, g.status) is distinct from (v_pct, v_status);
  perform app.sync_cell(p_goal_id);
  select g.parent_goal_id into v_parent_id from public.goal_nodes g where g.id = p_goal_id;
  perform app.refresh_progress_upwards(v_parent_id);
end;
$$;

-- A habit's period ends with the plan, so moving the plan's year or dates
-- changes how many occurrences are planned. Users update boards directly,
-- hence security definer.
create function app.boards_refresh_habits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_goal_id uuid;
begin
  for v_goal_id in
    select distinct r.goal_node_id
    from public.goal_repeat_rules r
    where r.board_id = new.id
  loop
    perform app.refresh_habit_progress(v_goal_id);
  end loop;
  return new;
end;
$$;

create trigger boards_refresh_habits
  after update of year, period_start, period_end on public.boards
  for each row
  when (
    (old.year, old.period_start, old.period_end)
      is distinct from (new.year, new.period_start, new.period_end)
  )
  execute function app.boards_refresh_habits();

-- ---------------------------------------------------------------------------
-- 5. duplicate_board. Same body as 20261226000300 (board limit included)
--    plus the habits: each copied habit keeps the rule in force on the day of
--    the copy, starting that day or on the first day of the new plan,
--    whichever is later. Checks are not copied, so a copied habit starts at 0%.
--    The day of the copy is the server's UTC date: the function takes no date.
-- ---------------------------------------------------------------------------
create or replace function app.duplicate_board(
  p_user_id uuid,
  p_board_id uuid,
  p_title text,
  p_year integer,
  p_reset_progress boolean
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_source public.boards;
  v_new public.boards;
  v_new_board_id uuid;
  v_goal_map jsonb;
  v_cell_map jsonb;
  v_reset boolean := coalesce(p_reset_progress, false);
  v_copy_date date := (now() at time zone 'utc')::date;
  v_rule_start date;
  v_goal_id uuid;
begin
  perform app.assert_board_owner(p_user_id, p_board_id);
  perform app.assert_board_quota(p_user_id);
  select b.* into v_source from public.boards b where b.id = p_board_id;

  insert into public.boards (user_id, title, year, period_start, period_end, theme_color)
  values (
    p_user_id,
    app.clean_title(coalesce(nullif(btrim(p_title), ''), left(v_source.title, 190) || ' (복사본)')),
    coalesce(p_year, v_source.year),
    case when p_year is null or p_year = v_source.year then v_source.period_start end,
    case when p_year is null or p_year = v_source.year then v_source.period_end end,
    v_source.theme_color
  )
  returning * into v_new;
  v_new_board_id := v_new.id;

  select coalesce(jsonb_object_agg(g.id::text, gen_random_uuid()::text), '{}'::jsonb)
  into v_goal_map
  from public.goal_nodes g where g.board_id = p_board_id;

  select coalesce(jsonb_object_agg(c.id::text, gen_random_uuid()::text), '{}'::jsonb)
  into v_cell_map
  from public.cells c where c.board_id = p_board_id;

  -- One statement, so parents and children may arrive in any order.
  insert into public.goal_nodes (
    id, user_id, board_id, parent_goal_id, level, title, memo, status, progress_pct,
    target_date, period, color, position_index, updated_by
  )
  select (v_goal_map ->> g.id::text)::uuid, p_user_id, v_new_board_id,
         (v_goal_map ->> g.parent_goal_id::text)::uuid, g.level, g.title, g.memo,
         case when v_reset then 'todo' else g.status end,
         case when v_reset then 0 else g.progress_pct end,
         case when v_reset then null else g.target_date end,
         g.period, g.color, g.position_index, 'user'
  from public.goal_nodes g
  where g.board_id = p_board_id;

  insert into public.goal_relations (user_id, board_id, source_goal_id, target_goal_id, relation_type)
  select p_user_id, v_new_board_id, (v_goal_map ->> r.source_goal_id::text)::uuid,
         (v_goal_map ->> r.target_goal_id::text)::uuid, r.relation_type
  from public.goal_relations r
  where r.board_id = p_board_id;

  insert into public.board_views (board_id, user_id, view_type, title, is_default, config)
  select v_new_board_id, p_user_id, v.view_type, v.title, v.is_default, v.config
  from public.board_views v
  where v.board_id = p_board_id;

  insert into public.cells (
    id, board_id, goal_node_id, level, parent_cell_id, position_index, title, memo, color,
    status, progress_pct, target_date, updated_by
  )
  select (v_cell_map ->> c.id::text)::uuid, v_new_board_id, g.id, g.level,
         (v_cell_map ->> c.parent_cell_id::text)::uuid, c.position_index, g.title, g.memo,
         g.color, g.status, g.progress_pct, g.target_date, g.updated_by
  from public.cells c
  join public.goal_nodes g on g.id = (v_goal_map ->> c.goal_node_id::text)::uuid
  where c.board_id = p_board_id;

  -- Habits: the version in force on the copy date (the first one when the
  -- habit has not started yet), as the only version of the copy.
  v_rule_start := greatest(
    v_copy_date,
    coalesce(v_new.period_start, make_date(v_new.year, 1, 1))
  );
  insert into public.goal_repeat_rules (
    user_id, board_id, goal_node_id, effective_from, kind, weekdays, times_per_week
  )
  select distinct on (r.goal_node_id)
         p_user_id, v_new_board_id, (v_goal_map ->> r.goal_node_id::text)::uuid, v_rule_start,
         r.kind, r.weekdays, r.times_per_week
  from public.goal_repeat_rules r
  where r.board_id = p_board_id
  order by r.goal_node_id,
           (r.effective_from <= v_copy_date) desc,
           case when r.effective_from <= v_copy_date then r.effective_from end desc,
           r.effective_from asc;

  -- Without their checks the copied habits are at 0%; store that, with the
  -- cells and the parents that average them.
  for v_goal_id in
    select r.goal_node_id from public.goal_repeat_rules r where r.board_id = v_new_board_id
  loop
    perform app.refresh_habit_progress(v_goal_id);
  end loop;

  return v_new_board_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Account deletion: the habit tables (20261226000100) are removed and
--    counted too, before the goals they hang off. Otherwise the same body as
--    20261226000000. Still callable by the service role only.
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

  delete from public.profiles where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('profiles', v_n);

  return v_counts;
end;
$$;

revoke execute on function public.account_delete_data(uuid) from public, anon, authenticated;
grant execute on function public.account_delete_data(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 7. The home reads history in two bounded steps: today's rows (a plain
--    select) and, with this function, one row per goal — its latest change
--    before `p_before` (the start of the user's day). A change is a row whose
--    progress moved or that checked a habit date; undo rows and habit
--    unchecks are skipped. Security invoker: RLS decides what the caller sees.
-- ---------------------------------------------------------------------------
create function public.goal_last_progress_logs(p_board_id uuid, p_before timestamptz)
returns setof public.progress_logs
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (l.goal_node_id) l.*
  from public.progress_logs l
  join public.goal_nodes g on g.id = l.goal_node_id
  where g.board_id = p_board_id
    and l.logged_at < p_before
    and coalesce(l.is_undo, false) = false
    and (l.previous_pct <> l.new_pct or l.habit_checked is true)
  order by l.goal_node_id, l.logged_at desc, l.id;
$$;

revoke execute on function public.goal_last_progress_logs(uuid, timestamptz) from public, anon;
grant execute on function public.goal_last_progress_logs(uuid, timestamptz)
  to authenticated, service_role;

-- New functions are executable by everyone by default. Close that again.
revoke execute on all functions in schema app from public;
