-- Blueprint — storage limits and hardening (security review, 2026-12-26)
--
-- One account must not be able to fill the shared free-tier database, and
-- scripted sign-ups must not be able to drain the shared AI budget.
--
--   boards            50 per user, archived ones included   too_many_boards
--   reminders         100 pending / 1000 in total per user   too_many_reminders
--   board_views       20 per board, config up to 16 kB       too_many_views / config_too_large
--   goal_relations    200 per board                          too_many_relations
--   AI drafts         a daily total across all users         (ai_claim_draft returns false)
--
-- Goals need no cap of their own: a board holds at most 73 and they are only
-- written through app.* functions. Error messages start with a stable code,
-- like the rest of the write functions.

-- ---------------------------------------------------------------------------
-- Boards: checked inside app.create_board / app.duplicate_board, the only
-- ways to make a board (clients have no insert privilege on boards).
-- ---------------------------------------------------------------------------
create function app.assert_board_quota(p_user_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- One board creation per user at a time, so parallel calls cannot both pass.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 21));
  if (select count(*) from public.boards b where b.user_id = p_user_id) >= 50 then
    raise exception 'too_many_boards: delete a board before making a new one (limit 50)'
      using errcode = '22023';
  end if;
end;
$$;

-- Same body as 20261223000100 plus the quota check.
create or replace function app.create_board(
  p_user_id uuid,
  p_title text,
  p_year integer,
  p_core_goal text,
  p_sub_goals jsonb,
  p_actor text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_sub_goals jsonb := coalesce(p_sub_goals, '[]'::jsonb);
  v_board_id uuid;
  v_core_cell_id uuid;
  v_sub_cell_id uuid;
  v_sub record;
  v_action record;
  v_actions jsonb;
begin
  if p_user_id is null then
    raise exception 'not_authenticated: sign in first' using errcode = '28000';
  end if;
  if p_actor not in ('user', 'ai_mcp') then
    raise exception 'invalid_actor: %', p_actor using errcode = '22023';
  end if;
  perform app.assert_board_quota(p_user_id);
  if jsonb_typeof(v_sub_goals) <> 'array' then
    raise exception 'invalid_sub_goals: expected an array' using errcode = '22023';
  end if;
  if jsonb_array_length(v_sub_goals) > 8 then
    raise exception 'too_many_sub_goals: at most 8' using errcode = '22023';
  end if;

  insert into public.boards (user_id, title, year)
  values (p_user_id, app.clean_title(p_title), p_year)
  returning id into v_board_id;

  insert into public.board_views (board_id, user_id, view_type, title, is_default)
  values (v_board_id, p_user_id, 'mandalart', '만다라트', true);

  v_core_cell_id := app.insert_goal_with_cell(
    p_user_id, v_board_id, null, 'core', 4, p_core_goal, null, null, null, p_actor
  );

  for v_sub in
    select t.item, t.ordinal::integer as ordinal
    from jsonb_array_elements(v_sub_goals) with ordinality as t (item, ordinal)
  loop
    if jsonb_typeof(v_sub.item) <> 'object' then
      raise exception 'invalid_sub_goals: each item is { title, actions? }' using errcode = '22023';
    end if;
    v_sub_cell_id := app.insert_goal_with_cell(
      p_user_id, v_board_id, v_core_cell_id, 'sub', app.slot_for(v_sub.ordinal),
      v_sub.item ->> 'title', null, null, null, p_actor
    );

    v_actions := coalesce(v_sub.item -> 'actions', '[]'::jsonb);
    if jsonb_typeof(v_actions) = 'null' then
      v_actions := '[]'::jsonb;
    end if;
    if jsonb_typeof(v_actions) <> 'array' then
      raise exception 'invalid_sub_goals: actions must be an array' using errcode = '22023';
    end if;
    if jsonb_array_length(v_actions) > 8 then
      raise exception 'too_many_actions: at most 8 per sub goal' using errcode = '22023';
    end if;

    for v_action in
      select t.title, t.ordinal::integer as ordinal
      from jsonb_array_elements_text(v_actions) with ordinality as t (title, ordinal)
    loop
      perform app.insert_goal_with_cell(
        p_user_id, v_board_id, v_sub_cell_id, 'action', app.slot_for(v_action.ordinal),
        v_action.title, null, null, null, p_actor
      );
    end loop;
  end loop;

  return v_board_id;
end;
$$;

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
  v_new_board_id uuid;
  v_goal_map jsonb;
  v_cell_map jsonb;
  v_reset boolean := coalesce(p_reset_progress, false);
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
  returning id into v_new_board_id;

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

  return v_new_board_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables that signed-in users may insert into directly: enforced by triggers,
-- so the limit holds for the API, the MCP server and any future function.
-- Security definer: the count must not depend on what RLS lets the caller see.
-- ---------------------------------------------------------------------------
create function app.reminders_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 22));
  if tg_op = 'INSERT' and (
    select count(*) from public.reminders r where r.user_id = new.user_id
  ) >= 1000 then
    raise exception 'too_many_reminders: delete old reminders first (limit 1000)'
      using errcode = '22023';
  end if;
  if new.status = 'pending' and (
    select count(*) from public.reminders r
    where r.user_id = new.user_id and r.status = 'pending' and r.id <> new.id
  ) >= 100 then
    raise exception 'too_many_reminders: at most 100 reminders can be waiting at a time'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger reminders_limit
  before insert or update of status, user_id on public.reminders
  for each row execute function app.reminders_limit();

create function app.board_views_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if octet_length(new.config::text) > 16384 then
    raise exception 'config_too_large: a view config may be at most 16 kB'
      using errcode = '22023';
  end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.board_id::text, 23));
    if (select count(*) from public.board_views v where v.board_id = new.board_id) >= 20 then
      raise exception 'too_many_views: at most 20 views per board' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

create trigger board_views_limit
  before insert or update of config on public.board_views
  for each row execute function app.board_views_limit();

create function app.goal_relations_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.board_id::text, 24));
  if (select count(*) from public.goal_relations r where r.board_id = new.board_id) >= 200 then
    raise exception 'too_many_relations: at most 200 links between goals per board'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger goal_relations_limit
  before insert on public.goal_relations
  for each row execute function app.goal_relations_limit();

-- ---------------------------------------------------------------------------
-- AI drafts: a daily total across all users on top of the per-user limit.
-- Replaces ai_claim_draft(uuid, integer, interval); calls that name only
-- p_user_id and p_limit keep working.
-- ---------------------------------------------------------------------------
create index ai_draft_requests_time on public.ai_draft_requests (created_at desc);

drop function public.ai_claim_draft(uuid, integer, interval);

-- Records one request and returns true, or returns false when the user has
-- used `p_limit` requests, or all users together `p_global_limit` requests,
-- in the last `p_window`. Locks: the user first, then the global counter —
-- always in this order — so parallel calls can neither both pass nor deadlock.
create function public.ai_claim_draft(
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
  select count(*) into v_used
  from public.ai_draft_requests r
  where r.created_at > now() - p_window;
  if v_used >= coalesce(p_global_limit, 1000) then
    return false;
  end if;

  insert into public.ai_draft_requests (user_id) values (p_user_id);
  return true;
end;
$$;

revoke execute on function public.ai_claim_draft(uuid, integer, interval, integer)
  from public, anon, authenticated;
grant execute on function public.ai_claim_draft(uuid, integer, interval, integer) to service_role;

-- ---------------------------------------------------------------------------
-- mcp_issue_token minted a token for any user id. Only a local script used
-- it; users make tokens with create_mcp_token() on the settings screen.
-- ---------------------------------------------------------------------------
drop function public.mcp_issue_token(uuid, text);

-- New functions are executable by everyone by default. Close that again.
revoke execute on all functions in schema app from public;
