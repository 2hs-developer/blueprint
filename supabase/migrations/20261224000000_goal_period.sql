-- Blueprint — set a goal's period (issue #4, REQ-08 / S-04)
--
-- `period` (year, half, quarter, month, week, day) lives on goal_nodes only;
-- it is not part of the mandalart cell, so it gets its own small function
-- instead of a new upsert_cell field (the upsert_cell contract stays as the
-- MCP tool table in PRD 5.1 describes it).

create function app.set_goal_period(
  p_user_id uuid,
  p_cell_id uuid,
  p_period text,
  p_actor text
)
returns public.goal_nodes
language plpgsql
set search_path = ''
as $$
declare
  v_cell public.cells;
  v_goal public.goal_nodes;
begin
  if p_actor not in ('user', 'ai_mcp') then
    raise exception 'invalid_actor: %', p_actor using errcode = '22023';
  end if;
  select c.* into v_cell from public.cells c where c.id = p_cell_id;
  if v_cell.id is null then
    raise exception 'cell_not_found: no such cell' using errcode = 'P0002';
  end if;
  perform app.assert_board_owner(p_user_id, v_cell.board_id);
  if p_period is not null
    and p_period not in ('year', 'half', 'quarter', 'month', 'week', 'day') then
    raise exception 'invalid_period: use year, half, quarter, month, week or day'
      using errcode = '22023';
  end if;

  update public.goal_nodes g
  set period = p_period, updated_by = p_actor
  where g.id = v_cell.goal_node_id
  returning g.* into v_goal;
  perform app.sync_cell(v_cell.goal_node_id);
  return v_goal;
end;
$$;

create function public.set_goal_period(p_cell_id uuid, p_period text)
returns public.goal_nodes
language sql
security definer
set search_path = ''
as $$
  select app.set_goal_period((select auth.uid()), p_cell_id, p_period, 'user');
$$;

revoke execute on function app.set_goal_period(uuid, uuid, text, text) from public;
revoke execute on function public.set_goal_period(uuid, text) from public, anon;
grant execute on function public.set_goal_period(uuid, text) to authenticated, service_role;
