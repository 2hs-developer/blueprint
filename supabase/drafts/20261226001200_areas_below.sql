-- Blueprint — areas below the board (flow 1, slice 8)
--
-- "AI 계획에 더하기": a full AI plan has eight areas, so what the person wrote
-- by hand needs a ninth. The mandalart has no place for one, and it must not
-- get one: apps already installed refuse a whole board with a cell outside
-- 0 to 8. The Goal Graph does have room. So these areas and their items are
-- goals WITHOUT a cell; the plan screen lists them under the nine boxes.
--
--   1. start_plan            takes 9 to 16 areas; the ones after the eighth go
--                            below the board. Up to eight areas nothing
--                            changes, app.start_plan (001100) is called as is
--   2. update_item_progress  progress by goal id, for an item without a cell
--
-- Nothing else needed a change: checks, repeats, stages and time of day are
-- addressed by goal id; progress averages goals, not cells; a copied board
-- copies goals; deleting a board or an account removes them.
--
-- An app or MCP server from before this migration shows such a plan without
-- these areas and with the right percentages. There are none of these plans
-- until a screen sends more than eight areas.
--
-- No new table, column or error code.

-- ---------------------------------------------------------------------------
-- 1. start_plan
-- ---------------------------------------------------------------------------
create function app.start_plan_with_more(p_user_id uuid, p_plan jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_areas jsonb := p_plan -> 'areas';
  v_first jsonb;
  v_none_in_first boolean;
  v_board_id uuid;
  v_board public.boards;
  v_core_id uuid;
  v_area_id uuid;
  v_goal_id uuid;
  v_area record;
  v_item record;
begin
  if jsonb_typeof(v_areas) is distinct from 'array' or jsonb_array_length(v_areas) <= 8 then
    return app.start_plan(p_user_id, p_plan);
  end if;
  if jsonb_array_length(v_areas) > 16 then
    raise exception 'too_many_sub_goals: at most 16' using errcode = '22023';
  end if;
  -- app.start_plan checks the first eight again; it does not see the others.
  if exists (
    select 1 from jsonb_array_elements(v_areas) as t (area)
    where jsonb_typeof(t.area -> 'items') is distinct from 'array'
  ) then
    raise exception 'invalid_plan: each area is { title, items }' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_areas) as t (area)
    where jsonb_array_length(t.area -> 'items') > 8
  ) then
    raise exception 'too_many_actions: at most 8 per sub goal' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(v_areas) as t (area)
    cross join jsonb_array_elements(t.area -> 'items') as u (item)
    where jsonb_typeof(u.item) <> 'object'
      or coalesce(u.item ->> 'time_of_day', 'any') not in ('morning', 'evening', 'any')
      or coalesce(jsonb_typeof(u.item -> 'doing'), 'null') not in ('boolean', 'null')
      or coalesce(jsonb_typeof(u.item -> 'repeat'), 'null') not in ('object', 'null')
  ) then
    raise exception 'invalid_plan: an item is { title, repeat, time_of_day, due_date, doing }'
      using errcode = '22023';
  end if;

  select jsonb_agg(t.area order by t.n) into v_first
  from jsonb_array_elements(v_areas) with ordinality as t (area, n)
  where t.n <= 8;
  v_none_in_first := not exists (
    select 1
    from jsonb_array_elements(v_first) as t (area)
    cross join jsonb_array_elements(t.area -> 'items') as u (item)
    where (u.item ->> 'doing')::boolean
  );
  -- Only items from below may be picked. app.start_plan wants one among the
  -- first eight areas, so it gets one, which is taken back right after.
  if v_none_in_first and exists (
    select 1
    from jsonb_array_elements(v_areas) as t (area)
    cross join jsonb_array_elements(t.area -> 'items') as u (item)
    where (u.item ->> 'doing')::boolean
  ) then
    select jsonb_set(v_first, array[(t.n - 1)::text, 'items', '0', 'doing'], 'true'::jsonb)
    into v_first
    from jsonb_array_elements(v_first) with ordinality as t (area, n)
    where jsonb_array_length(t.area -> 'items') > 0
    order by t.n
    limit 1;
  end if;

  v_board_id := app.start_plan(p_user_id, jsonb_set(p_plan, '{areas}', v_first));
  select b.* into v_board from public.boards b where b.id = v_board_id;
  if v_none_in_first then
    update public.goal_nodes g set stage = 'later'
    where g.board_id = v_board.id and g.stage = 'doing';
  end if;
  select g.id into v_core_id from public.goal_nodes g
  where g.board_id = v_board.id and g.level = 'core';

  for v_area in
    select t.area, t.n::integer as n
    from jsonb_array_elements(v_areas) with ordinality as t (area, n)
    where t.n > 8
    order by t.n
  loop
    -- From 100 on: below the board, also when a slot becomes free later
    -- (BELOW_BOARD_POSITION in packages/shared-types).
    insert into public.goal_nodes (
      user_id, board_id, parent_goal_id, level, title, position_index, updated_by
    )
    values (
      p_user_id, v_board.id, v_core_id, 'sub', app.clean_title(v_area.area ->> 'title'),
      91 + v_area.n, 'user'
    )
    returning id into v_area_id;

    for v_item in
      select u.item, u.n::integer as n
      from jsonb_array_elements(v_area.area -> 'items') with ordinality as u (item, n)
      order by u.n
    loop
      insert into public.goal_nodes (
        user_id, board_id, parent_goal_id, level, title, position_index, updated_by,
        stage, time_of_day, target_date
      )
      values (
        p_user_id, v_board.id, v_area_id, 'action', app.clean_title(v_item.item ->> 'title'),
        app.slot_for(v_item.n), 'user',
        case when (v_item.item ->> 'doing')::boolean then 'doing' else 'later' end,
        coalesce(v_item.item ->> 'time_of_day', 'any'),
        case
          when v_item.item ->> 'due_date' is not null
            and coalesce(jsonb_typeof(v_item.item -> 'repeat'), 'null') = 'null'
          then least(app.plan_date(v_item.item ->> 'due_date'), v_board.period_end)
        end
      )
      returning id into v_goal_id;
      if jsonb_typeof(v_item.item -> 'repeat') = 'object' then
        perform app.set_goal_repeat(
          p_user_id, v_goal_id, v_item.item -> 'repeat', v_board.period_start, 'app'
        );
      end if;
    end loop;
  end loop;
  return v_board.id;
end;
$$;

-- Same body as 20261226001100; it only calls the function above.
create or replace function public.start_plan(p_plan jsonb, p_change_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_hash bytea := app.request_hash('start_plan', '[]'::jsonb);
  v_first jsonb;
  v_board_id uuid;
begin
  if p_change_id is null then
    raise exception 'invalid_plan: a change id is required' using errcode = '22023';
  end if;
  v_first := app.applied_change(v_user_id, p_change_id, v_hash);
  if v_first is null then
    v_board_id := app.start_plan_with_more(v_user_id, p_plan);
    perform app.record_applied_change(
      v_user_id, p_change_id, v_hash, jsonb_build_object('id', v_board_id)
    );
  end if;
  delete from public.plan_starts p where p.user_id = v_user_id and p.change_id = p_change_id;
  perform app.clear_old_plan_starts();
  return jsonb_build_object(
    'board_id', coalesce(v_board_id, (v_first ->> 'id')::uuid), 'repeated', v_first is not null
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Progress by goal id. The rules of app.update_progress (20261226000400)
--    move, unchanged, into app.set_item_progress, so there is one copy of
--    them; app.update_progress finds the goal of its cell and calls it.
--    public.update_progress and mcp_update_progress are not touched.
-- ---------------------------------------------------------------------------
create function app.set_item_progress(
  p_user_id uuid,
  p_goal_id uuid,
  p_progress_pct integer,
  p_status text,
  p_note text,
  p_source text,
  p_is_undo boolean
)
returns public.goal_nodes
language plpgsql
set search_path = ''
as $$
declare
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

  select g.* into v_goal from public.goal_nodes g
  where g.id = p_goal_id and g.user_id = p_user_id
  for update;
  if v_goal.id is null then
    raise exception 'goal_not_found: no such goal' using errcode = 'P0002';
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
      (select c.id from public.cells c where c.goal_node_id = v_goal.id),
      v_goal.id, v_note, v_goal.progress_pct, v_pct, p_source, coalesce(p_is_undo, false)
    );
  end if;

  perform app.refresh_progress_upwards(v_goal.parent_goal_id);

  select g.* into v_goal from public.goal_nodes g where g.id = v_goal.id;
  return v_goal;
end;
$$;

create or replace function app.update_progress(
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
  v_goal_id uuid;
begin
  select g.id into v_goal_id
  from public.cells c
  join public.goal_nodes g on g.id = c.goal_node_id
  where c.id = p_cell_id and g.user_id = p_user_id;
  if v_goal_id is null and p_user_id is not null then
    raise exception 'cell_not_found: no such cell' using errcode = 'P0002';
  end if;
  perform app.set_item_progress(
    p_user_id, v_goal_id, p_progress_pct, p_status, p_note, p_source, p_is_undo
  );
  select c.* into v_cell from public.cells c where c.id = p_cell_id;
  return v_cell;
end;
$$;

-- What public.update_progress is for a cell: applied once per change id, and
-- refused with progress_conflict when the goal is not at p_expected_pct.
create function public.update_item_progress(
  p_goal_id uuid,
  p_progress_pct integer default null,
  p_status text default null,
  p_note text default null,
  p_source text default 'app',
  p_is_undo boolean default false,
  p_change_id uuid default null,
  p_expected_pct integer default null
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
  -- 'mcp' marks changes made by an AI agent; only the MCP server may use it.
  if p_source = 'mcp' then
    raise exception 'invalid_source: mcp is reserved for the MCP server' using errcode = '22023';
  end if;

  if p_change_id is not null then
    v_hash := app.request_hash('update_item_progress', jsonb_build_array(
      p_goal_id, p_progress_pct, p_status, p_note, p_source, coalesce(p_is_undo, false)
    ));
    v_first := app.applied_change(v_user_id, p_change_id, v_hash);
  end if;
  if v_first is not null or p_expected_pct is not null then
    -- Locks the goal, so the value cannot change between here and the write.
    select g.* into v_goal from public.goal_nodes g
    where g.id = p_goal_id and g.user_id = v_user_id
    for update;
    if v_goal.id is null then
      raise exception 'goal_not_found: no such goal' using errcode = 'P0002';
    end if;
    if v_first is not null then
      return jsonb_populate_record(v_goal, v_first);
    end if;
    if v_goal.progress_pct <> p_expected_pct then
      raise exception 'progress_conflict: the goal is at % percent, not %',
        v_goal.progress_pct, p_expected_pct using errcode = '22023';
    end if;
  end if;

  v_goal := app.set_item_progress(
    v_user_id, p_goal_id, p_progress_pct, p_status, p_note, p_source, p_is_undo
  );

  if p_change_id is not null then
    perform app.record_applied_change(v_user_id, p_change_id, v_hash, jsonb_build_object(
      'progress_pct', v_goal.progress_pct, 'status', v_goal.status, 'updated_at', v_goal.updated_at
    ));
  end if;
  return v_goal;
end;
$$;

revoke execute on function
  public.update_item_progress(uuid, integer, text, text, text, boolean, uuid, integer)
from public, anon;
grant execute on function
  public.update_item_progress(uuid, integer, text, text, text, boolean, uuid, integer)
to authenticated, service_role;

-- New functions are executable by everyone by default. Close that again.
revoke execute on all functions in schema app from public;
