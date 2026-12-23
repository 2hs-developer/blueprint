-- Blueprint — write functions (issue #2, PRD 3 / 4.4 / 5.1)
--
-- Every change to a goal goes through one of these functions:
--   goal_nodes write -> parent progress recalculation (PRD 4.4)
--   -> cells projection sync -> progress_logs row, all in one transaction.
--
-- Two layers:
--   app.*     implementation. Takes the acting user id. Not exposed.
--   public.*  what web and mobile call through the API. Uses auth.uid().
-- The MCP server (issue #3) reuses app.* for the user its token belongs to.
--
-- Error messages start with a stable code (`not_authenticated: ...`) so
-- callers can branch on it. The progress rules mirror packages/core
-- (src/progress/rules.ts); keep both in step.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create function app.assert_board_owner(p_user_id uuid, p_board_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_user_id is null then
    raise exception 'not_authenticated: sign in first' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.boards b where b.id = p_board_id and b.user_id = p_user_id
  ) then
    raise exception 'board_not_found: no such board' using errcode = 'P0002';
  end if;
end;
$$;

create function app.clean_title(p_title text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
begin
  if v_title = '' then
    raise exception 'title_required: a goal needs a title' using errcode = '22023';
  end if;
  if char_length(v_title) > 200 then
    raise exception 'title_too_long: at most 200 characters' using errcode = '22023';
  end if;
  return v_title;
end;
$$;

-- Slot (0..8 without the center 4) of the n-th child, n starting at 1.
create function app.slot_for(p_ordinal integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select (array[0, 1, 2, 3, 5, 6, 7, 8])[p_ordinal];
$$;

-- Copies the goal's values onto its mandalart cell.
create function app.sync_cell(p_goal_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.cells c
  set title = g.title,
      memo = g.memo,
      color = g.color,
      status = g.status,
      progress_pct = g.progress_pct,
      target_date = g.target_date,
      updated_by = g.updated_by
  from public.goal_nodes g
  where g.id = p_goal_id
    and c.goal_node_id = g.id
    and (c.title, c.memo, c.color, c.status, c.progress_pct, c.target_date, c.updated_by)
      is distinct from
        (g.title, g.memo, g.color, g.status, g.progress_pct, g.target_date, g.updated_by);
$$;

-- Unrounded progress of a goal (PRD 4.4-3, 4.4-5): its own value without
-- children, otherwise the average of eight child slots (empty slots = 0).
create function app.goal_exact_progress(p_goal_id uuid)
returns numeric
language plpgsql
stable
set search_path = ''
as $$
declare
  v_count integer;
  v_sum numeric;
begin
  select count(*), coalesce(sum(app.goal_exact_progress(c.id)), 0)
  into v_count, v_sum
  from public.goal_nodes c
  where c.parent_goal_id = p_goal_id;

  if v_count = 0 then
    return (select g.progress_pct from public.goal_nodes g where g.id = p_goal_id);
  end if;
  return v_sum / greatest(8, v_count);
end;
$$;

-- Recalculates a goal and all its ancestors. A goal without children keeps
-- its stored value (PRD 4.4-3: it goes back to direct input).
create function app.refresh_progress_upwards(p_goal_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid := p_goal_id;
  v_pct integer;
  v_status text;
begin
  while v_id is not null loop
    if exists (select 1 from public.goal_nodes c where c.parent_goal_id = v_id) then
      v_pct := least(100, greatest(0, floor(app.goal_exact_progress(v_id) + 0.5)))::integer;
      v_status := case
        when v_pct >= 100 then 'done'
        when v_pct <= 0 then 'todo'
        else 'in_progress'
      end;
      update public.goal_nodes g
      set progress_pct = v_pct, status = v_status
      where g.id = v_id and (g.progress_pct, g.status) is distinct from (v_pct, v_status);
      perform app.sync_cell(v_id);
    end if;
    select g.parent_goal_id into v_id from public.goal_nodes g where g.id = v_id;
  end loop;
end;
$$;

-- Creates a goal node and its cell. Returns the cell id.
create function app.insert_goal_with_cell(
  p_user_id uuid,
  p_board_id uuid,
  p_parent_cell_id uuid,
  p_level text,
  p_position_index integer,
  p_title text,
  p_memo text,
  p_target_date date,
  p_color text,
  p_actor text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_parent_goal_id uuid;
  v_goal_id uuid;
  v_cell_id uuid;
begin
  if p_parent_cell_id is not null then
    select c.goal_node_id into v_parent_goal_id
    from public.cells c
    where c.id = p_parent_cell_id and c.board_id = p_board_id;
  end if;

  insert into public.goal_nodes (
    user_id, board_id, parent_goal_id, level, title, memo, target_date, color,
    position_index, updated_by
  )
  values (
    p_user_id, p_board_id, v_parent_goal_id, p_level, app.clean_title(p_title), p_memo,
    p_target_date, p_color, p_position_index, p_actor
  )
  returning id into v_goal_id;

  insert into public.cells (
    board_id, goal_node_id, level, parent_cell_id, position_index, title, memo, color,
    target_date, updated_by
  )
  select g.board_id, g.id, g.level, p_parent_cell_id, p_position_index, g.title, g.memo,
         g.color, g.target_date, g.updated_by
  from public.goal_nodes g
  where g.id = v_goal_id
  returning id into v_cell_id;

  return v_cell_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- create_board — board + default mandalart view + core goal, optionally with
-- up to 8 sub goals of the shape { "title": text, "actions": [text, ...] }.
-- ---------------------------------------------------------------------------
create function app.create_board(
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

-- ---------------------------------------------------------------------------
-- upsert_cell — create or edit one goal through its mandalart cell.
-- Address it by p_cell_id, or by (p_level, p_parent_id, p_position_index).
-- p_fields may hold title, memo, target_date, color; a key that is absent is
-- left unchanged, a null value clears it (title cannot be cleared).
-- ---------------------------------------------------------------------------
create function app.upsert_cell(
  p_user_id uuid,
  p_board_id uuid,
  p_cell_id uuid,
  p_level text,
  p_parent_id uuid,
  p_position_index integer,
  p_fields jsonb,
  p_actor text
)
returns public.cells
language plpgsql
set search_path = ''
as $$
declare
  v_fields jsonb := coalesce(p_fields, '{}'::jsonb);
  v_cell public.cells;
  v_parent public.cells;
  v_cell_id uuid;
  v_unknown text;
begin
  perform app.assert_board_owner(p_user_id, p_board_id);
  if p_actor not in ('user', 'ai_mcp') then
    raise exception 'invalid_actor: %', p_actor using errcode = '22023';
  end if;
  if jsonb_typeof(v_fields) <> 'object' then
    raise exception 'invalid_fields: expected an object' using errcode = '22023';
  end if;
  select k into v_unknown
  from jsonb_object_keys(v_fields) as k
  where k not in ('title', 'memo', 'target_date', 'color')
  limit 1;
  if v_unknown is not null then
    raise exception 'invalid_fields: unknown field %', v_unknown using errcode = '22023';
  end if;

  if p_cell_id is not null then
    select c.* into v_cell from public.cells c
    where c.id = p_cell_id and c.board_id = p_board_id;
    if v_cell.id is null then
      raise exception 'cell_not_found: no such cell on this board' using errcode = 'P0002';
    end if;
  elsif p_level = 'core' then
    if p_parent_id is not null or coalesce(p_position_index, 4) <> 4 then
      raise exception 'invalid_position: the core goal has no parent and sits at 4'
        using errcode = '22023';
    end if;
    select c.* into v_cell from public.cells c
    where c.board_id = p_board_id and c.level = 'core';
  elsif p_level in ('sub', 'action') then
    if p_parent_id is null then
      raise exception 'parent_required: sub and action goals need parent_id'
        using errcode = '22023';
    end if;
    if p_position_index is null or p_position_index not in (0, 1, 2, 3, 5, 6, 7, 8) then
      raise exception 'invalid_position: use 0-3 or 5-8 (4 is the parent goal)'
        using errcode = '22023';
    end if;
    select c.* into v_parent from public.cells c
    where c.id = p_parent_id and c.board_id = p_board_id;
    if v_parent.id is null then
      raise exception 'parent_not_found: no such parent cell on this board'
        using errcode = 'P0002';
    end if;
    if (p_level = 'sub' and v_parent.level <> 'core')
      or (p_level = 'action' and v_parent.level <> 'sub') then
      raise exception 'invalid_parent: a sub goal goes under the core goal, an action under a sub goal'
        using errcode = '22023';
    end if;
    select c.* into v_cell from public.cells c
    where c.parent_cell_id = p_parent_id and c.position_index = p_position_index;
  else
    raise exception 'invalid_level: give cell_id, or level core, sub or action'
      using errcode = '22023';
  end if;

  if v_cell.id is not null then
    update public.goal_nodes g
    set title = case when v_fields ? 'title'
          then app.clean_title(v_fields ->> 'title') else g.title end,
        memo = case when v_fields ? 'memo' then v_fields ->> 'memo' else g.memo end,
        target_date = case when v_fields ? 'target_date'
          then (v_fields ->> 'target_date')::date else g.target_date end,
        color = case when v_fields ? 'color' then v_fields ->> 'color' else g.color end,
        updated_by = p_actor
    where g.id = v_cell.goal_node_id;
    perform app.sync_cell(v_cell.goal_node_id);
    v_cell_id := v_cell.id;
  else
    if p_level = 'core' then
      raise exception 'cell_not_found: this board has no core goal' using errcode = 'P0002';
    end if;
    v_cell_id := app.insert_goal_with_cell(
      p_user_id, p_board_id, p_parent_id, p_level, p_position_index,
      v_fields ->> 'title', v_fields ->> 'memo', (v_fields ->> 'target_date')::date,
      v_fields ->> 'color', p_actor
    );
    -- The parent now has a child, so its progress becomes calculated.
    perform app.refresh_progress_upwards(v_parent.goal_node_id);
  end if;

  select c.* into v_cell from public.cells c where c.id = v_cell_id;
  return v_cell;
end;
$$;

-- ---------------------------------------------------------------------------
-- update_progress — direct progress input for a goal without children.
-- Rules: PRD 4.4-6 (same as applyProgressInput in packages/core).
-- ---------------------------------------------------------------------------
create function app.update_progress(
  p_user_id uuid,
  p_cell_id uuid,
  p_progress_pct integer,
  p_status text,
  p_note text,
  p_source text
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
    insert into public.progress_logs (cell_id, goal_node_id, delta_note, previous_pct, new_pct, source)
    values (v_cell.id, v_goal.id, v_note, v_goal.progress_pct, v_pct, p_source);
  end if;

  perform app.refresh_progress_upwards(v_goal.parent_goal_id);

  select c.* into v_cell from public.cells c where c.id = p_cell_id;
  return v_cell;
end;
$$;

-- ---------------------------------------------------------------------------
-- delete_cell — empties a square: removes the goal and everything under it.
-- The core goal cannot be removed; delete the board instead.
-- ---------------------------------------------------------------------------
create function app.delete_cell(p_user_id uuid, p_cell_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_goal public.goal_nodes;
begin
  if p_user_id is null then
    raise exception 'not_authenticated: sign in first' using errcode = '28000';
  end if;
  select g.* into v_goal
  from public.cells c
  join public.goal_nodes g on g.id = c.goal_node_id
  where c.id = p_cell_id and g.user_id = p_user_id;
  if v_goal.id is null then
    raise exception 'cell_not_found: no such cell' using errcode = 'P0002';
  end if;
  if v_goal.level = 'core' then
    raise exception 'core_goal_required: delete the board to remove its core goal'
      using errcode = '22023';
  end if;

  delete from public.goal_nodes g where g.id = v_goal.id;
  perform app.refresh_progress_upwards(v_goal.parent_goal_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- duplicate_board — copies the Goal Graph, relations, views and mandalart
-- cells into a new board. Progress history is never copied.
-- p_reset_progress = true starts the copy at 0% (reuse a plan for a new year).
-- ---------------------------------------------------------------------------
create function app.duplicate_board(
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
-- Public API for signed-in users (web and mobile). Each one acts as auth.uid().
-- ---------------------------------------------------------------------------
create function public.create_board(
  p_title text,
  p_year integer,
  p_core_goal text,
  p_sub_goals jsonb default '[]'::jsonb
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select app.create_board((select auth.uid()), p_title, p_year, p_core_goal, p_sub_goals, 'user');
$$;

create function public.upsert_cell(
  p_board_id uuid,
  p_fields jsonb,
  p_cell_id uuid default null,
  p_level text default null,
  p_parent_id uuid default null,
  p_position_index integer default null
)
returns public.cells
language sql
security definer
set search_path = ''
as $$
  select app.upsert_cell(
    (select auth.uid()), p_board_id, p_cell_id, p_level, p_parent_id, p_position_index,
    p_fields, 'user'
  );
$$;

create function public.update_progress(
  p_cell_id uuid,
  p_progress_pct integer default null,
  p_status text default null,
  p_note text default null,
  p_source text default 'app'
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
    (select auth.uid()), p_cell_id, p_progress_pct, p_status, p_note, p_source
  );
end;
$$;

create function public.delete_cell(p_cell_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select app.delete_cell((select auth.uid()), p_cell_id);
$$;

create function public.duplicate_board(
  p_board_id uuid,
  p_title text default null,
  p_year integer default null,
  p_reset_progress boolean default false
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select app.duplicate_board((select auth.uid()), p_board_id, p_title, p_year, p_reset_progress);
$$;

-- Functions are executable by everyone by default. Close that, then open the
-- public API to signed-in users only.
revoke execute on all functions in schema app from public;
revoke execute on function
  public.create_board(text, integer, text, jsonb),
  public.upsert_cell(uuid, jsonb, uuid, text, uuid, integer),
  public.update_progress(uuid, integer, text, text, text),
  public.delete_cell(uuid),
  public.duplicate_board(uuid, text, integer, boolean)
from public, anon;

grant execute on function
  public.create_board(text, integer, text, jsonb),
  public.upsert_cell(uuid, jsonb, uuid, text, uuid, integer),
  public.update_progress(uuid, integer, text, text, text),
  public.delete_cell(uuid),
  public.duplicate_board(uuid, text, integer, boolean)
to authenticated, service_role;
