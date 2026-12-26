-- Blueprint — a drafted plan starts with its repeats (issue #10, D-50)
--
-- create_board optionally takes the repeat rules of the actions it creates.
-- Board, goals and rules are one transaction: a rule that is refused undoes
-- the whole call, so there is never a board with some of its repeats. The
-- change id (20261226000700) covers all of it.
--
--   p_repeats       [{ "sub": 0, "action": 2, "rule": {"kind": "daily"} }, ...]
--                   `sub` and `action` count from 0 in p_sub_goals; `rule` is
--                   what set_goal_repeat takes and is checked there.
--   p_repeats_from  the user's local date the rules start on. Part of when
--                   the call is made, not of what is asked for: a retry after
--                   midnight may send the new date with the same change id.
--
-- Without p_repeats nothing changes, the stored request hash included: a call
-- answered before this migration can still be repeated after it. The app.*
-- functions and mcp_create_board are not touched.
--
-- New error code: invalid_repeats (not a list, or no such action).

create function app.set_board_repeats(
  p_user_id uuid,
  p_board_id uuid,
  p_repeats jsonb,
  p_from date
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_item jsonb;
  v_goal_id uuid;
begin
  if jsonb_typeof(p_repeats) <> 'array' or jsonb_array_length(p_repeats) > 64 then
    raise exception 'invalid_repeats: expected a list of at most 64' using errcode = '22023';
  end if;
  for v_item in select t.item from jsonb_array_elements(p_repeats) as t (item)
  loop
    if jsonb_typeof(v_item) <> 'object'
      or coalesce(v_item ->> 'sub', '') !~ '^[0-7]$'
      or coalesce(v_item ->> 'action', '') !~ '^[0-7]$'
      or jsonb_typeof(v_item -> 'rule') is distinct from 'object' then
      raise exception 'invalid_repeats: each item is { sub, action, rule }' using errcode = '22023';
    end if;
    -- app.create_board put the n-th child in the n-th slot.
    select a.goal_node_id into v_goal_id
    from public.cells s
    join public.cells a on a.parent_cell_id = s.id and a.level = 'action'
    where s.board_id = p_board_id and s.level = 'sub'
      and s.position_index = app.slot_for((v_item ->> 'sub')::integer + 1)
      and a.position_index = app.slot_for((v_item ->> 'action')::integer + 1);
    if v_goal_id is null then
      raise exception 'invalid_repeats: no action % under sub goal %',
        v_item ->> 'action', v_item ->> 'sub' using errcode = '22023';
    end if;
    perform app.set_goal_repeat(p_user_id, v_goal_id, v_item -> 'rule', p_from, 'app');
  end loop;
end;
$$;

-- Replaced, not overloaded: two versions would make existing calls ambiguous.
drop function public.create_board(text, integer, text, jsonb, text, uuid);

create function public.create_board(
  p_title text,
  p_year integer,
  p_core_goal text,
  p_sub_goals jsonb default '[]'::jsonb,
  p_view_type text default null,
  p_change_id uuid default null,
  p_repeats jsonb default null,
  p_repeats_from date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_request jsonb;
  v_hash bytea;
  v_first jsonb;
  v_board_id uuid;
begin
  if p_change_id is not null then
    v_request := jsonb_build_array(
      p_title, p_year, p_core_goal, coalesce(p_sub_goals, '[]'::jsonb),
      coalesce(p_view_type, 'mandalart')
    );
    if p_repeats is not null then
      v_request := v_request || jsonb_build_array(p_repeats);
    end if;
    v_hash := app.request_hash('create_board', v_request);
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
  if p_repeats is not null then
    perform app.set_board_repeats(v_user_id, v_board_id, p_repeats, p_repeats_from);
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
  public.create_board(text, integer, text, jsonb, text, uuid, jsonb, date)
from public, anon;
grant execute on function
  public.create_board(text, integer, text, jsonb, text, uuid, jsonb, date)
to authenticated, service_role;

-- New functions are executable by everyone by default. Close that again.
revoke execute on all functions in schema app from public;
