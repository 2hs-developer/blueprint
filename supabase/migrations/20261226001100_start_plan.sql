-- Blueprint — starting a plan (flow 1, D-50, D-52 to D-54, D-57)
--
--   1. goal_nodes.stage        doing / later. Null: nobody has chosen on this
--                              plan, so today's list keeps the rule it had
--      goal_nodes.time_of_day  morning / evening / any
--   2. early checks            on a plan with a start day, a habit may be
--                              checked before that day. It counts as one more
--                              time, and never makes a day in between a miss
--   3. progress                a plan with a start day averages the items it
--                              has; older plans keep eight slots per goal
--   4. start_plan              board, period, items, repeats, picks and the
--                              person's words in one transaction, once per
--                              change id; removes the row in plan_starts
--   5. update_item             start, stop, time of day after the start
--   6. duplicate_board         copies the new values
--
-- set_goal_repeat keeps its arguments. Clearing a repeat still removes its
-- rows, but the goal remembers them (past_repeats), so no recorded day is lost.
--
-- boards.period_start is the start day. Nothing wrote it before this
-- migration, so it also tells the plans made by start_plan from older ones.
--
-- EXISTING PLANS are not touched: stage null, time of day 'any', no start day.
-- Their today list, percentages and checks stay as they are. The first time a
-- person starts or stops one item of such a plan, the others get a stage too
-- (update_item). create_board, mcp_create_board and every other function keep
-- their arguments and behaviour, so the apps and the MCP server deployed
-- before this migration keep working.
--
-- New error codes: invalid_plan, nothing_picked, invalid_item.

-- Give up instead of making everyone wait behind this file for a busy table.
-- Nothing is applied then; run it again.
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Columns. They live on goal_nodes only, like period: a mandalart cell has
--    no use for them.
-- ---------------------------------------------------------------------------
alter table public.goal_nodes
  add column stage text check (stage in ('doing', 'later')),
  add column time_of_day text not null default 'any'
    check (time_of_day in ('morning', 'evening', 'any')),
  -- The repeat a goal had before it was turned off, so that its recorded days
  -- count again when it repeats again. Written by set_goal_repeat only.
  add column past_repeats jsonb,
  add constraint goal_nodes_stage_of_actions check (stage is null or level = 'action');

-- Stopping an item ends its repeat on a date instead of losing it. One day
-- before effective_from: stopped before its first day.
alter table public.goal_repeat_rules
  add column last_date date,
  add constraint goal_repeat_rules_last_date check (last_date >= effective_from - 1);

-- ---------------------------------------------------------------------------
-- 2. Early checks. Same rule in packages/core/src/habits/rules.ts; keep both
--    in step. A check before the first rule is early when the habit starts
--    together with its plan.
-- ---------------------------------------------------------------------------
create or replace function app.habit_counts(p_goal_id uuid)
returns table (planned integer, done integer)
language sql
stable
set search_path = ''
as $$
  with span as (
    select g.board_id, min(r.effective_from) as start_date
    from public.goal_nodes g
    join public.goal_repeat_rules r on r.goal_node_id = g.id
    where g.id = p_goal_id
    group by g.board_id
  ),
  days as (
    select d::date as day, false as early
    from span s,
      generate_series(
        s.start_date::timestamp,
        app.habit_period_end(s.board_id, s.start_date)::timestamp,
        interval '1 day'
      ) as d
    union all
    select c.check_date, true
    from span s
    join public.boards b on b.id = s.board_id and b.period_start = s.start_date
    join public.habit_checks c on c.goal_node_id = p_goal_id and c.check_date < s.start_date
  ),
  ruled as (
    select
      d.day,
      r.effective_from,
      r.kind,
      r.times_per_week,
      date_trunc('week', d.day::timestamp) as week,
      (d.early or r.kind <> 'weekdays' or extract(isodow from d.day)::smallint = any (r.weekdays))
        as scheduled,
      exists (
        select 1 from public.habit_checks c
        where c.goal_node_id = p_goal_id and c.check_date = d.day
      ) as checked
    from days d
    cross join span s
    cross join lateral (
      select v.* from public.goal_repeat_rules v
      where v.goal_node_id = p_goal_id and v.effective_from <= greatest(d.day, s.start_date)
      order by v.effective_from desc
      limit 1
    ) r
    -- Stopped and started again: the days in between are not planned. While
    -- it is still stopped the rest of the plan counts, so that stopping
    -- neither raises the percentage nor makes the goal done.
    where r.last_date is null or d.day <= r.last_date or not exists (
      select 1 from public.goal_repeat_rules n
      where n.goal_node_id = p_goal_id and n.effective_from > r.effective_from
    )
  ),
  slots as (
    select
      case when kind = 'weekly_count'
        then least(times_per_week, count(*))
        else count(*) filter (where scheduled)
      end as planned,
      case when kind = 'weekly_count'
        then least(count(*) filter (where checked), times_per_week, count(*))
        else count(*) filter (where scheduled and checked)
      end as done
    from ruled
    group by effective_from, kind, times_per_week, week
  )
  select coalesce(sum(s.planned), 0)::integer, coalesce(sum(s.done), 0)::integer
  from slots s;
$$;

-- Same body as 20261226000100 except for the dates before the start.
create or replace function app.set_habit_check(
  p_user_id uuid,
  p_goal_id uuid,
  p_date date,
  p_checked boolean,
  p_source text
)
returns public.goal_nodes
language plpgsql
set search_path = ''
as $$
declare
  v_goal public.goal_nodes;
  v_start date;
  v_rule public.goal_repeat_rules;
  v_changed integer;
  v_early boolean;
begin
  if p_user_id is null then
    raise exception 'not_authenticated: sign in first' using errcode = '28000';
  end if;
  if p_source is null or p_source not in ('app', 'web', 'widget', 'mcp') then
    raise exception 'invalid_source: %', p_source using errcode = '22023';
  end if;
  if p_date is null or p_checked is null then
    raise exception 'invalid_date: give the date and whether it is checked'
      using errcode = '22023';
  end if;

  select g.* into v_goal from public.goal_nodes g
  where g.id = p_goal_id and g.user_id = p_user_id
  for update;
  if v_goal.id is null then
    raise exception 'goal_not_found: no such goal' using errcode = 'P0002';
  end if;

  select min(r.effective_from) into v_start
  from public.goal_repeat_rules r where r.goal_node_id = v_goal.id;
  if v_start is null then
    raise exception 'not_a_habit: set a repeat rule first' using errcode = '22023';
  end if;

  if p_checked then
    -- Early: the habit starts with its plan, and the plan exists already. (A
    -- local date can be a day behind the UTC date of created_at.)
    v_early := p_date < v_start and exists (
      select 1 from public.boards b
      where b.id = v_goal.board_id and b.period_start = v_start
        and p_date >= (b.created_at at time zone 'utc')::date - 1
    );
    if (p_date < v_start and not v_early)
      or p_date > app.habit_period_end(v_goal.board_id, v_start) then
      raise exception 'invalid_date: outside the period of this habit' using errcode = '22023';
    end if;
    select r.* into v_rule from public.goal_repeat_rules r
    where r.goal_node_id = v_goal.id and r.effective_from <= p_date
    order by r.effective_from desc
    limit 1;
    if not v_early and v_rule.last_date < p_date then
      raise exception 'invalid_date: this item was stopped before that day'
        using errcode = '22023';
    end if;
    if not v_early and v_rule.kind = 'weekdays'
      and not (extract(isodow from p_date)::smallint = any (v_rule.weekdays)) then
      raise exception 'invalid_date: not one of the chosen weekdays' using errcode = '22023';
    end if;
    insert into public.habit_checks (user_id, board_id, goal_node_id, check_date, source)
    values (v_goal.user_id, v_goal.board_id, v_goal.id, p_date, p_source)
    on conflict (goal_node_id, check_date) do nothing;
  else
    delete from public.habit_checks c
    where c.goal_node_id = v_goal.id and c.check_date = p_date;
  end if;
  get diagnostics v_changed = row_count;
  if v_changed = 0 then
    return v_goal;
  end if;

  update public.goal_nodes g
  set updated_by = case when p_source = 'mcp' then 'ai_mcp' else 'user' end
  where g.id = v_goal.id;
  perform app.refresh_habit_progress(v_goal.id);

  -- Always logged, even when the rounded percentage did not move.
  insert into public.progress_logs (
    cell_id, goal_node_id, previous_pct, new_pct, source, habit_date, habit_checked
  )
  select (select c.id from public.cells c where c.goal_node_id = g.id),
         g.id, v_goal.progress_pct, g.progress_pct, p_source, p_date, p_checked
  from public.goal_nodes g
  where g.id = v_goal.id;

  select g.* into v_goal from public.goal_nodes g where g.id = v_goal.id;
  return v_goal;
end;
$$;

-- Same body as 20261226000100, but clearing the rule keeps what it said, and
-- setting one again brings it back.
create or replace function app.set_goal_repeat(
  p_user_id uuid,
  p_goal_id uuid,
  p_rule jsonb,
  p_effective_from date,
  p_source text
)
returns public.goal_nodes
language plpgsql
set search_path = ''
as $$
declare
  v_goal public.goal_nodes;
  v_kind text;
  v_weekdays smallint[];
  v_times smallint;
  v_unknown text;
  v_stopped boolean;
begin
  if p_user_id is null then
    raise exception 'not_authenticated: sign in first' using errcode = '28000';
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

  if p_rule is null or jsonb_typeof(p_rule) = 'null' then
    -- The rows go, so every caller sees a goal without a repeat, as before.
    -- What they said is kept: from p_effective_from (else today) it is off.
    update public.goal_nodes g
    set past_repeats = past.versions
    from (
      select jsonb_agg(
        jsonb_build_object(
          'effective_from', r.effective_from, 'kind', r.kind, 'weekdays', r.weekdays,
          'times_per_week', r.times_per_week,
          -- Never before a day already checked: that day keeps counting.
          'last_date', greatest(
            coalesce(
              r.last_date,
              greatest(
                r.effective_from,
                coalesce(p_effective_from, (now() at time zone 'utc')::date)
              ) - 1
            ),
            (select max(c.check_date) from public.habit_checks c where c.goal_node_id = v_goal.id)
          )
        )
        order by r.effective_from
      ) as versions
      from public.goal_repeat_rules r where r.goal_node_id = v_goal.id
    ) past
    where g.id = v_goal.id and past.versions is not null
    returning g.* into v_goal;
    delete from public.goal_repeat_rules r where r.goal_node_id = p_goal_id;
    select g.* into v_goal from public.goal_nodes g where g.id = p_goal_id;
    return v_goal;
  end if;

  if exists (select 1 from public.goal_nodes c where c.parent_goal_id = v_goal.id) then
    raise exception 'derived_progress_locked: this goal is calculated from the goals under it'
      using errcode = '22023';
  end if;
  if p_effective_from is null then
    raise exception 'invalid_date: say from which date the rule applies' using errcode = '22023';
  end if;
  -- Changed before the plan starts: it still starts with the plan, so days
  -- done early keep counting. greatest() skips the null of older plans.
  p_effective_from := greatest(
    p_effective_from, (select b.period_start from public.boards b where b.id = v_goal.board_id)
  );
  if jsonb_typeof(p_rule) <> 'object' then
    raise exception 'invalid_repeat: expected an object' using errcode = '22023';
  end if;
  select k into v_unknown
  from jsonb_object_keys(p_rule) as k
  where k not in ('kind', 'weekdays', 'times_per_week')
  limit 1;
  if v_unknown is not null then
    raise exception 'invalid_repeat: unknown field %', v_unknown using errcode = '22023';
  end if;

  v_kind := p_rule ->> 'kind';
  if v_kind = 'daily' then
    null;
  elsif v_kind = 'weekdays' then
    if jsonb_typeof(p_rule -> 'weekdays') is distinct from 'array'
      or jsonb_array_length(p_rule -> 'weekdays') = 0
      or exists (
        select 1 from jsonb_array_elements_text(p_rule -> 'weekdays') as t (value)
        where t.value !~ '^[1-7]$'
      ) then
      raise exception 'invalid_repeat: weekdays is a list of 1 (Monday) to 7 (Sunday)'
        using errcode = '22023';
    end if;
    select array_agg(distinct t.value::smallint order by t.value::smallint) into v_weekdays
    from jsonb_array_elements_text(p_rule -> 'weekdays') as t (value);
  elsif v_kind = 'weekly_count' then
    if jsonb_typeof(p_rule -> 'times_per_week') is distinct from 'number'
      or (p_rule ->> 'times_per_week') !~ '^[1-7]$' then
      raise exception 'invalid_repeat: times_per_week is 1 to 7' using errcode = '22023';
    end if;
    v_times := (p_rule ->> 'times_per_week')::smallint;
  else
    raise exception 'invalid_repeat: kind is daily, weekdays or weekly_count'
      using errcode = '22023';
  end if;

  -- Repeats again after it was off: the days recorded then count again. Left
  -- out when that would make the habit longer than the 5 years it may run.
  if v_goal.past_repeats is not null then
    insert into public.goal_repeat_rules (
      user_id, board_id, goal_node_id, effective_from, kind, weekdays, times_per_week, last_date
    )
    select v_goal.user_id, v_goal.board_id, v_goal.id, p.effective_from, p.kind, p.weekdays,
           p.times_per_week, least(p.last_date, p_effective_from - 1)
    from jsonb_to_recordset(v_goal.past_repeats) as p (
      effective_from date, kind text, weekdays smallint[], times_per_week smallint, last_date date
    )
    where p.effective_from < p_effective_from
      and app.habit_period_end(v_goal.board_id, p.effective_from)
        < (p.effective_from + interval '5 years')::date
      and not exists (
        select 1 from public.goal_repeat_rules r where r.goal_node_id = v_goal.id
      );
    update public.goal_nodes g set past_repeats = null where g.id = v_goal.id;
  end if;

  -- A stopped item stays stopped when only its repeat is changed.
  v_stopped := v_goal.stage = 'later' and exists (
    select 1 from public.goal_repeat_rules r
    where r.goal_node_id = v_goal.id and r.last_date is not null
  );
  delete from public.goal_repeat_rules r
  where r.goal_node_id = v_goal.id and r.effective_from >= p_effective_from;
  insert into public.goal_repeat_rules (
    user_id, board_id, goal_node_id, effective_from, kind, weekdays, times_per_week, last_date
  )
  values (v_goal.user_id, v_goal.board_id, v_goal.id, p_effective_from, v_kind, v_weekdays, v_times,
    case when v_stopped then p_effective_from - 1 end);

  update public.goal_nodes g
  set updated_by = case when p_source = 'mcp' then 'ai_mcp' else 'user' end
  where g.id = v_goal.id;
  perform app.refresh_habit_progress(v_goal.id);

  -- Turning a goal into a habit (or changing its rule) can move its value.
  insert into public.progress_logs (cell_id, goal_node_id, previous_pct, new_pct, source)
  select (select c.id from public.cells c where c.goal_node_id = g.id),
         g.id, v_goal.progress_pct, g.progress_pct, p_source
  from public.goal_nodes g
  where g.id = v_goal.id and g.progress_pct <> v_goal.progress_pct;

  select g.* into v_goal from public.goal_nodes g where g.id = v_goal.id;
  return v_goal;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Progress of a goal with goals under it. Without a start day nothing
--    changes: the average of eight child slots (PRD 4.4-3). With one, it is
--    the average of all action goals below it, so a plan of three items is at
--    100% when all three are done. With 8 x 8 items both are the same number.
--    Same rule: computeProgress(..., { countBy: 'items' }) in packages/core.
-- ---------------------------------------------------------------------------
create or replace function app.goal_exact_progress(p_goal_id uuid)
returns numeric
language plpgsql
stable
set search_path = ''
as $$
declare
  v_count integer;
  v_sum numeric;
begin
  if not exists (select 1 from public.goal_nodes c where c.parent_goal_id = p_goal_id) then
    return (select g.progress_pct from public.goal_nodes g where g.id = p_goal_id);
  end if;

  if exists (
    select 1 from public.goal_nodes g
    join public.boards b on b.id = g.board_id
    where g.id = p_goal_id and b.period_start is not null
  ) then
    return (
      with recursive under as (
        select c.id, c.level, c.progress_pct from public.goal_nodes c
        where c.parent_goal_id = p_goal_id
        union all
        select c.id, c.level, c.progress_pct
        from under u
        join public.goal_nodes c on c.parent_goal_id = u.id
      )
      select coalesce(avg(u.progress_pct) filter (where u.level = 'action'), 0)
      from under u
      where not exists (select 1 from public.goal_nodes c where c.parent_goal_id = u.id)
    );
  end if;

  select count(*), coalesce(sum(app.goal_exact_progress(c.id)), 0)
  into v_count, v_sum
  from public.goal_nodes c
  where c.parent_goal_id = p_goal_id;
  return v_sum / greatest(8, v_count);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. start_plan. p_plan is StartPlanInputSchema (packages/shared-types):
--      { title, wish, line, view_type, start_day, end_day,
--        areas: [{ title, items: [{ title, repeat, time_of_day, due_date,
--                                   doing }] }] }
--    A due date after the end of the plan becomes the end. An item that
--    repeats has no due date. Items not picked keep their repeat, for the day
--    they are started.
-- ---------------------------------------------------------------------------
create function app.plan_date(p_value text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_value is null then
    return null;
  end if;
  if p_value !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'invalid_date: use YYYY-MM-DD' using errcode = '22023';
  end if;
  return p_value::date;
exception when datetime_field_overflow then
  raise exception 'invalid_date: no such day' using errcode = '22023';
end;
$$;

create function app.start_plan(p_user_id uuid, p_plan jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_start date;
  v_end date;
  v_line text := nullif(btrim(coalesce(p_plan ->> 'line', '')), '');
  -- A plan written by hand may have no wish: its center then says the title.
  v_wish text := coalesce(nullif(btrim(p_plan ->> 'wish'), ''), p_plan ->> 'title');
  v_areas jsonb;
  v_repeats jsonb;
  v_board_id uuid;
begin
  if p_user_id is null then
    raise exception 'not_authenticated: sign in first' using errcode = '28000';
  end if;
  if jsonb_typeof(p_plan) is distinct from 'object'
    or jsonb_typeof(p_plan -> 'areas') is distinct from 'array' then
    raise exception 'invalid_plan: expected { areas: [...] }' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_plan -> 'areas') as t (area)
    where jsonb_typeof(t.area -> 'items') is distinct from 'array'
  ) then
    raise exception 'invalid_plan: each area is { title, items }' using errcode = '22023';
  end if;
  v_start := app.plan_date(p_plan ->> 'start_day');
  v_end := app.plan_date(p_plan ->> 'end_day');
  if v_start is null or v_end is null or v_end < v_start
    or v_end >= (v_start + interval '5 years')::date then
    raise exception 'invalid_date: a plan needs a start day and an end day within 5 years'
      using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_plan -> 'areas') as t (area)
    cross join jsonb_array_elements(t.area -> 'items') as u (item)
    where jsonb_typeof(u.item) <> 'object'
      or coalesce(u.item ->> 'time_of_day', 'any') not in ('morning', 'evening', 'any')
      or coalesce(jsonb_typeof(u.item -> 'doing'), 'null') not in ('boolean', 'null')
      or coalesce(jsonb_typeof(u.item -> 'repeat'), 'null') not in ('object', 'null')
  ) then
    raise exception 'invalid_plan: an item is { title, repeat, time_of_day, due_date, doing }'
      using errcode = '22023';
  end if;
  if not exists (
    select 1
    from jsonb_array_elements(p_plan -> 'areas') as t (area)
    cross join jsonb_array_elements(t.area -> 'items') as u (item)
    where (u.item ->> 'doing')::boolean
  ) then
    raise exception 'nothing_picked: choose at least one item to start with'
      using errcode = '22023';
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'title', t.area ->> 'title',
      'actions', (
        select coalesce(jsonb_agg(u.item ->> 'title' order by u.n), '[]'::jsonb)
        from jsonb_array_elements(t.area -> 'items') with ordinality as u (item, n)
      )
    )
    order by t.n
  ) into v_areas
  from jsonb_array_elements(p_plan -> 'areas') with ordinality as t (area, n);

  v_board_id := app.create_board(
    p_user_id, p_plan ->> 'title', extract(year from v_end)::integer, v_wish, v_areas, 'user'
  );
  -- Before the items: habits end with the plan, and progress counts by item.
  update public.boards b set period_start = v_start, period_end = v_end where b.id = v_board_id;

  if v_line is not null and v_line <> v_wish then
    update public.goal_nodes g set memo = left(v_line, 5000)
    where g.board_id = v_board_id and g.level = 'core';
  end if;

  -- app.create_board put the n-th child in the n-th slot.
  update public.goal_nodes g
  set stage = case when (u.item ->> 'doing')::boolean then 'doing' else 'later' end,
      time_of_day = coalesce(u.item ->> 'time_of_day', 'any'),
      -- least() skips nulls: without the first test, no date would mean the end.
      target_date = case
        when u.item ->> 'due_date' is not null
          and coalesce(jsonb_typeof(u.item -> 'repeat'), 'null') = 'null'
        then least(app.plan_date(u.item ->> 'due_date'), v_end)
      end
  from jsonb_array_elements(p_plan -> 'areas') with ordinality as t (area, n)
  cross join jsonb_array_elements(t.area -> 'items') with ordinality as u (item, n)
  join public.cells s on s.board_id = v_board_id and s.level = 'sub'
    and s.position_index = app.slot_for(t.n::integer)
  join public.cells a on a.parent_cell_id = s.id and a.level = 'action'
    and a.position_index = app.slot_for(u.n::integer)
  where g.id = a.goal_node_id;
  perform app.sync_cell(g.id) from public.goal_nodes g
  where g.board_id = v_board_id and (g.memo is not null or g.target_date is not null);

  select jsonb_agg(
    jsonb_build_object('sub', t.n - 1, 'action', u.n - 1, 'rule', u.item -> 'repeat')
  ) into v_repeats
  from jsonb_array_elements(p_plan -> 'areas') with ordinality as t (area, n)
  cross join jsonb_array_elements(t.area -> 'items') with ordinality as u (item, n)
  where jsonb_typeof(u.item -> 'repeat') = 'object';
  if v_repeats is not null then
    perform app.set_board_repeats(p_user_id, v_board_id, v_repeats, v_start);
  end if;

  if p_plan ->> 'view_type' is not null then
    perform app.set_default_view(p_user_id, v_board_id, p_plan ->> 'view_type');
  end if;
  return v_board_id;
end;
$$;

-- Returns { board_id, repeated }. The change id alone decides: a repeat after
-- a lost answer gets the plan already made (repeated: true), also when the
-- picks were changed in between, because a second plan or a button that never
-- works again would be worse. p_change_id is the one in plan_starts; that row
-- goes with the start. A plan written by hand without a row brings its own.
create function public.start_plan(p_plan jsonb, p_change_id uuid)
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
    v_board_id := app.start_plan(v_user_id, p_plan);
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
-- 5. update_item — the parts of an item that upsert_cell and set_goal_repeat
--    do not cover. p_fields: { stage, from, time_of_day }, all optional.
--
--      stage 'doing'  start it. A repeating item needs "from", the person's
--                     date it starts on: without any check yet, its repeat
--                     begins there (never before the plan). With checks it
--                     goes on from there, and they all count
--      stage 'later'  stop it. Checks, repeat and progress stay. A repeating
--                     item needs "from" too: the date from which it is no
--                     longer done (or the day after the last checked one, when
--                     that is later). Started again later, the days in
--                     between are not planned, so they are not missed
--    There is no separate paused state. Done is the goal's status.
--
--    On a plan where nobody chose before, the other items are sorted once:
--    those that repeat, have a due date or were begun are being done, the
--    rest wait.
-- ---------------------------------------------------------------------------
create function app.update_item(p_user_id uuid, p_goal_id uuid, p_fields jsonb)
returns public.goal_nodes
language plpgsql
set search_path = ''
as $$
declare
  v_goal public.goal_nodes;
  v_board public.boards;
  v_stage text := p_fields ->> 'stage';
  v_from date;
  v_rule public.goal_repeat_rules;
begin
  if p_user_id is null then
    raise exception 'not_authenticated: sign in first' using errcode = '28000';
  end if;
  if jsonb_typeof(p_fields) is distinct from 'object'
    or exists (
      select 1 from jsonb_object_keys(p_fields) as k
      where k not in ('stage', 'from', 'time_of_day')
    )
    or (p_fields ? 'stage' and coalesce(v_stage, '') not in ('doing', 'later'))
    or (p_fields ? 'time_of_day'
      and coalesce(p_fields ->> 'time_of_day', '') not in ('morning', 'evening', 'any')) then
    raise exception 'invalid_item: use stage, from and time_of_day' using errcode = '22023';
  end if;
  v_from := app.plan_date(p_fields ->> 'from');

  -- The board first, then its goals: one choice per plan at a time.
  select b.* into v_board
  from public.boards b
  join public.goal_nodes g on g.board_id = b.id
  where g.id = p_goal_id and b.user_id = p_user_id
  for no key update of b;
  select g.* into v_goal from public.goal_nodes g
  where g.id = p_goal_id and g.user_id = p_user_id
  for update;
  if v_goal.id is null then
    raise exception 'goal_not_found: no such goal' using errcode = 'P0002';
  end if;
  if v_goal.level <> 'action' then
    raise exception 'invalid_item: only an action goal can be started or stopped'
      using errcode = '22023';
  end if;

  if v_stage is not null and not exists (
    select 1 from public.goal_nodes g where g.board_id = v_board.id and g.stage is not null
  ) then
    update public.goal_nodes g
    set stage = case
      when g.status <> 'todo' or g.target_date is not null
        or exists (select 1 from public.goal_repeat_rules r where r.goal_node_id = g.id)
      then 'doing' else 'later' end
    where g.board_id = v_board.id and g.level = 'action';
    select g.stage into v_goal.stage from public.goal_nodes g where g.id = v_goal.id;
  end if;

  if v_stage is distinct from v_goal.stage and v_stage is not null then
    select r.* into v_rule from public.goal_repeat_rules r
    where r.goal_node_id = v_goal.id
    order by r.effective_from desc
    limit 1;
  end if;
  if v_rule.id is not null then
    if v_from is null then
      raise exception 'invalid_date: say from which day' using errcode = '22023';
    end if;
    if v_stage = 'later' then
      -- The version in force and any that was to follow it.
      update public.goal_repeat_rules r
      set last_date = greatest(
        r.effective_from - 1,
        v_from - 1,
        (select max(c.check_date) from public.habit_checks c where c.goal_node_id = v_goal.id)
      )
      where r.goal_node_id = v_goal.id and r.effective_from >= coalesce(
        (
          select max(x.effective_from) from public.goal_repeat_rules x
          where x.goal_node_id = v_goal.id and x.effective_from <= v_from
        ),
        r.effective_from
      );
    else
      v_from := greatest(v_from, v_board.period_start);
      if not exists (select 1 from public.habit_checks c where c.goal_node_id = v_goal.id) then
        delete from public.goal_repeat_rules r
        where r.goal_node_id = v_goal.id and r.id <> v_rule.id;
        update public.goal_repeat_rules r
        set effective_from = v_from, last_date = null
        where r.id = v_rule.id;
      elsif v_rule.effective_from > v_from then
        -- A change of repeat was to follow later: it begins with the restart.
        delete from public.goal_repeat_rules r
        where r.goal_node_id = v_goal.id and r.effective_from >= v_from and r.id <> v_rule.id;
        update public.goal_repeat_rules r
        set effective_from = v_from, last_date = null
        where r.id = v_rule.id;
      elsif v_from <= v_rule.last_date + 1 then
        update public.goal_repeat_rules r set last_date = null where r.id = v_rule.id;
      elsif v_rule.last_date is not null then
        insert into public.goal_repeat_rules (
          user_id, board_id, goal_node_id, effective_from, kind, weekdays, times_per_week
        )
        values (
          v_goal.user_id, v_goal.board_id, v_goal.id, v_from,
          v_rule.kind, v_rule.weekdays, v_rule.times_per_week
        );
      end if;
    end if;
    perform app.refresh_habit_progress(v_goal.id);
  end if;

  update public.goal_nodes g
  set stage = coalesce(v_stage, g.stage),
      time_of_day = coalesce(p_fields ->> 'time_of_day', g.time_of_day),
      updated_by = 'user'
  where g.id = v_goal.id
  returning g.* into v_goal;
  perform app.sync_cell(v_goal.id);
  return v_goal;
end;
$$;

create function public.update_item(p_goal_id uuid, p_fields jsonb)
returns public.goal_nodes
language sql
security definer
set search_path = ''
as $$
  select app.update_item((select auth.uid()), p_goal_id, p_fields);
$$;

revoke execute on function public.start_plan(jsonb, uuid), public.update_item(uuid, jsonb)
from public, anon;
grant execute on function public.start_plan(jsonb, uuid), public.update_item(uuid, jsonb)
to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. duplicate_board: same body as 20261226000400 plus stage and time of day.
--    The copy of a plan with a start day has one too: the same for the same
--    year, else 1 January of the new year.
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
    case
      when p_year is null or p_year = v_source.year then v_source.period_start
      when v_source.period_start is not null then make_date(p_year, 1, 1)
    end,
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
    target_date, period, color, position_index, updated_by, stage, time_of_day
  )
  select (v_goal_map ->> g.id::text)::uuid, p_user_id, v_new_board_id,
         (v_goal_map ->> g.parent_goal_id::text)::uuid, g.level, g.title, g.memo,
         case when v_reset then 'todo' else g.status end,
         case when v_reset then 0 else g.progress_pct end,
         case when v_reset then null else g.target_date end,
         g.period, g.color, g.position_index, 'user', g.stage, g.time_of_day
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

-- New functions are executable by everyone by default. Close that again.
revoke execute on all functions in schema app from public;
