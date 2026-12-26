-- Blueprint — one plan in three formats (D-47, D-48)
--
-- 9칸 표 (mandalart), 할 일 목록 (task_list) and 마인드맵 (mindmap) are lenses
-- over the same Goal Graph. Everything here writes `board_views` only:
-- goal_nodes, goal_relations, cells and progress_logs are never touched, and
-- a board keeps its mandalart cells whatever its default view is, because
-- goal writes are addressed through them.
--
--   1. board_views.view_type   also accepts 'task_list'
--   2. set_default_view        switches a board's default view (new)
--   3. create_board            optional p_view_type, null = mandalart
--
-- app.create_board and mcp_create_board are unchanged, so the MCP / REST
-- tools behave exactly as before and do not offer the choice.

-- ---------------------------------------------------------------------------
-- 1. The new view type. One statement: the table is never without a check.
-- ---------------------------------------------------------------------------
alter table public.board_views
  drop constraint board_views_view_type_check,
  add constraint board_views_view_type_check check (
    view_type in (
      'mandalart', 'quarterly_roadmap', 'monthly_roadmap', 'okr',
      'eisenhower', 'routine_table', 'mindmap', 'task_list'
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Switching. Only formats that have a renderer are accepted; add a line to
--    app.plan_format_title when another one gets its screens (and to
--    PlanFormatSchema in packages/shared-types).
-- ---------------------------------------------------------------------------
create function app.plan_format_title(p_view_type text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_title text := case p_view_type
    when 'mandalart' then '만다라트'
    when 'task_list' then '할 일 목록'
    when 'mindmap' then '마인드맵'
  end;
begin
  if v_title is null then
    raise exception 'unsupported_view: use mandalart, task_list or mindmap'
      using errcode = '22023';
  end if;
  return v_title;
end;
$$;

-- Makes the board's view of this type the default, creating the row when the
-- board has none. Repeating it changes nothing. Archived boards are allowed,
-- like every other write on a board.
create function app.set_default_view(p_user_id uuid, p_board_id uuid, p_view_type text)
returns public.board_views
language plpgsql
set search_path = ''
as $$
declare
  v_title text;
  v_view public.board_views;
begin
  perform app.assert_board_owner(p_user_id, p_board_id);
  v_title := app.plan_format_title(p_view_type);

  -- One switch per board at a time. The row lock also keeps the board from
  -- being deleted meanwhile; the advisory lock is the one the view limit
  -- trigger takes, so rows inserted directly wait as well.
  perform 1 from public.boards b
  where b.id = p_board_id and b.user_id = p_user_id
  for no key update;
  if not found then
    raise exception 'board_not_found: no such board' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_board_id::text, 23));

  -- A board may hold several views of one type: prefer the current default,
  -- then the oldest.
  select v.* into v_view
  from public.board_views v
  where v.board_id = p_board_id and v.view_type = p_view_type
  order by v.is_default desc, v.created_at, v.id
  limit 1;
  if v_view.is_default then
    return v_view;
  end if;

  -- Clear first: the unique index allows one default at any moment.
  update public.board_views v
  set is_default = false
  where v.board_id = p_board_id and v.is_default;

  if v_view.id is null then
    insert into public.board_views (board_id, user_id, view_type, title, is_default)
    values (p_board_id, p_user_id, p_view_type, v_title, true)
    returning * into v_view;
  else
    update public.board_views v
    set is_default = true
    where v.id = v_view.id
    returning v.* into v_view;
  end if;
  return v_view;
end;
$$;

create function public.set_default_view(p_board_id uuid, p_view_type text)
returns public.board_views
language sql
security definer
set search_path = ''
as $$
  select app.set_default_view((select auth.uid()), p_board_id, p_view_type);
$$;

-- ---------------------------------------------------------------------------
-- 3. create_board with a format. The four-argument version is replaced, not
--    overloaded: two versions would make existing calls ambiguous. Calls
--    without p_view_type run the same code as before.
-- ---------------------------------------------------------------------------
drop function public.create_board(text, integer, text, jsonb);

create function public.create_board(
  p_title text,
  p_year integer,
  p_core_goal text,
  p_sub_goals jsonb default '[]'::jsonb,
  p_view_type text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_board_id uuid;
begin
  v_board_id := app.create_board(v_user_id, p_title, p_year, p_core_goal, p_sub_goals, 'user');
  -- The board starts with its mandalart view; another choice joins it as the
  -- default. A refused type undoes the whole call.
  if p_view_type is not null then
    perform app.set_default_view(v_user_id, v_board_id, p_view_type);
  end if;
  return v_board_id;
end;
$$;

revoke execute on function
  public.create_board(text, integer, text, jsonb, text),
  public.set_default_view(uuid, text)
from public, anon;
grant execute on function
  public.create_board(text, integer, text, jsonb, text),
  public.set_default_view(uuid, text)
to authenticated, service_role;

-- New functions are executable by everyone by default. Close that again.
revoke execute on all functions in schema app from public;
