-- Blueprint — daily habits and routines (issue #10, REQ-17, decision OD-07)
--
-- A goal with a repeat rule is a habit. Both tables hang off goal_nodes, so
-- they are part of the Goal Graph and no view owns them.
--
--   goal_repeat_rules   versions of a goal's rule: daily, chosen weekdays, or
--                       N times a week. A version applies from its
--                       effective_from (a local date) until the next one.
--   habit_checks        "done on this local date", one row per goal and date.
--
-- Progress (same rule as packages/core/src/habits/rules.ts; keep both in step)
--   progress_pct = occurrences done / occurrences planned over the habit's
--   period (first rule start .. end of the plan). It is recalculated and
--   stored here whenever a rule or a check changes — never because time
--   passes — and parents average it like any other goal (PRD 4.4).
--
-- Dates are the user's local calendar dates, sent by the client. Nothing here
-- derives a date from the server clock.
--
-- Write path: clients only read the two tables. They write through
-- set_goal_repeat() and set_habit_check(), which update the goal, its
-- mandalart cell, the parents and progress_logs in one transaction.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.goal_repeat_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  board_id uuid not null,
  goal_node_id uuid not null,
  effective_from date not null,
  kind text not null check (kind in ('daily', 'weekdays', 'weekly_count')),
  -- ISO weekdays, 1 = Monday ... 7 = Sunday; sorted and unique.
  weekdays smallint[],
  times_per_week smallint,
  created_at timestamptz not null default now(),
  constraint goal_repeat_rules_board_owner_fkey foreign key (board_id, user_id)
    references public.boards (id, user_id) on delete cascade,
  constraint goal_repeat_rules_goal_fkey foreign key (goal_node_id, board_id)
    references public.goal_nodes (id, board_id) on delete cascade,
  constraint goal_repeat_rules_version_key unique (goal_node_id, effective_from),
  constraint goal_repeat_rules_shape check (
    (kind = 'daily' and weekdays is null and times_per_week is null)
    or (
      kind = 'weekdays' and times_per_week is null and weekdays is not null
      and cardinality(weekdays) between 1 and 7
      and weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
    )
    or (kind = 'weekly_count' and weekdays is null and times_per_week between 1 and 7)
  )
);

create index goal_repeat_rules_board_idx on public.goal_repeat_rules (board_id);
create index goal_repeat_rules_user_idx on public.goal_repeat_rules (user_id);

create table public.habit_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  board_id uuid not null,
  goal_node_id uuid not null,
  check_date date not null,
  source text not null check (source in ('app', 'web', 'widget', 'mcp')),
  created_at timestamptz not null default now(),
  constraint habit_checks_board_owner_fkey foreign key (board_id, user_id)
    references public.boards (id, user_id) on delete cascade,
  constraint habit_checks_goal_fkey foreign key (goal_node_id, board_id)
    references public.goal_nodes (id, board_id) on delete cascade,
  -- One check per goal and date: checking twice is the same as checking once.
  constraint habit_checks_goal_date_key unique (goal_node_id, check_date)
);

-- A week of checks for a whole board (routine table, widget W-02).
create index habit_checks_board_date_idx on public.habit_checks (board_id, check_date);
create index habit_checks_user_idx on public.habit_checks (user_id);

-- A check or uncheck is logged with the date it is about (REQ-17 ③).
alter table public.progress_logs
  add column habit_date date,
  add column habit_checked boolean,
  add constraint progress_logs_habit_pair check ((habit_date is null) = (habit_checked is null));

-- ---------------------------------------------------------------------------
-- Row level security: read own rows; writes go through the functions below.
-- ---------------------------------------------------------------------------
alter table public.goal_repeat_rules enable row level security;
alter table public.habit_checks enable row level security;

create policy goal_repeat_rules_select_own on public.goal_repeat_rules for select to authenticated
  using (user_id = (select auth.uid()));
create policy habit_checks_select_own on public.habit_checks for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.goal_repeat_rules, public.habit_checks from anon, authenticated;
grant select on public.goal_repeat_rules, public.habit_checks to authenticated;
grant all on public.goal_repeat_rules, public.habit_checks to service_role;

-- ---------------------------------------------------------------------------
-- Progress
-- ---------------------------------------------------------------------------

-- Last date of a habit's period: the end of the plan (period_end, or
-- 31 December of the board's year). A habit started after the plan ended
-- runs to the end of the year it started in.
create function app.habit_period_end(p_board_id uuid, p_start date)
returns date
language sql
stable
set search_path = ''
as $$
  select case
    when x.plan_end >= p_start then x.plan_end
    else make_date(extract(year from p_start)::integer, 12, 31)
  end
  from (
    select coalesce(b.period_end, make_date(b.year, 12, 31)) as plan_end
    from public.boards b
    where b.id = p_board_id
  ) x;
$$;

-- Occurrences planned and done over the habit's period.
--   daily          one per day
--   weekdays       one per chosen weekday
--   weekly_count   per rule version and week (Monday to Sunday):
--                  least(N, days available); extra checks add nothing
create function app.habit_counts(p_goal_id uuid)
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
    select d::date as day
    from span s,
      generate_series(
        s.start_date::timestamp,
        app.habit_period_end(s.board_id, s.start_date)::timestamp,
        interval '1 day'
      ) as d
  ),
  ruled as (
    select
      d.day,
      r.effective_from,
      r.kind,
      r.times_per_week,
      date_trunc('week', d.day::timestamp) as week,
      (r.kind <> 'weekdays' or extract(isodow from d.day)::smallint = any (r.weekdays))
        as scheduled,
      exists (
        select 1 from public.habit_checks c
        where c.goal_node_id = p_goal_id and c.check_date = d.day
      ) as checked
    from days d
    cross join lateral (
      select v.* from public.goal_repeat_rules v
      where v.goal_node_id = p_goal_id and v.effective_from <= d.day
      order by v.effective_from desc
      limit 1
    ) r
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

-- Integer progress (0.5 rounds up). One check is at least 1%, and 100% means
-- every occurrence is done.
create function app.habit_progress_pct(p_done integer, p_planned integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_planned <= 0 or p_done <= 0 then 0
    when p_done >= p_planned then 100
    else least(99, greatest(1, floor(100.0 * p_done / p_planned + 0.5)))::integer
  end;
$$;

-- Recalculates and stores a habit goal's progress, then its parents'.
-- Does nothing for a goal without a rule.
create function app.refresh_habit_progress(p_goal_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_pct integer;
  v_status text;
  v_parent_id uuid;
begin
  if not exists (select 1 from public.goal_repeat_rules r where r.goal_node_id = p_goal_id) then
    return;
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

-- ---------------------------------------------------------------------------
-- set_goal_repeat — set the rule from a local date on, or clear it.
--   p_rule  {"kind":"daily"}
--           {"kind":"weekdays","weekdays":[1,3,5]}       1 = Monday ... 7 = Sunday
--           {"kind":"weekly_count","times_per_week":3}
--           null clears the rule: the goal keeps its last value and takes
--           direct input again. Checks are kept as history.
-- Versions that start on or after p_effective_from are replaced; earlier
-- ones stay, so the weeks before the change keep their old rule.
-- ---------------------------------------------------------------------------
create function app.set_goal_repeat(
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
    delete from public.goal_repeat_rules r where r.goal_node_id = v_goal.id;
    return v_goal;
  end if;

  if exists (select 1 from public.goal_nodes c where c.parent_goal_id = v_goal.id) then
    raise exception 'derived_progress_locked: this goal is calculated from the goals under it'
      using errcode = '22023';
  end if;
  if p_effective_from is null then
    raise exception 'invalid_date: say from which date the rule applies' using errcode = '22023';
  end if;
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

  delete from public.goal_repeat_rules r
  where r.goal_node_id = v_goal.id and r.effective_from >= p_effective_from;
  insert into public.goal_repeat_rules (
    user_id, board_id, goal_node_id, effective_from, kind, weekdays, times_per_week
  )
  values (v_goal.user_id, v_goal.board_id, v_goal.id, p_effective_from, v_kind, v_weekdays, v_times);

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
-- set_habit_check — check (p_checked = true) or uncheck one local date.
-- Repeating the same call changes nothing and logs nothing.
-- A date can be checked when it is inside the habit's period and, for a
-- weekday rule, one of the chosen weekdays. Any existing check can be undone.
-- ---------------------------------------------------------------------------
create function app.set_habit_check(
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
    if p_date < v_start or p_date > app.habit_period_end(v_goal.board_id, v_start) then
      raise exception 'invalid_date: outside the period of this habit' using errcode = '22023';
    end if;
    select r.* into v_rule from public.goal_repeat_rules r
    where r.goal_node_id = v_goal.id and r.effective_from <= p_date
    order by r.effective_from desc
    limit 1;
    if v_rule.kind = 'weekdays'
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

-- ---------------------------------------------------------------------------
-- A habit's value is never typed in: update_progress refuses it, for the
-- apps and for the MCP tool alike (the tool's name and inputs do not change).
-- The original function keeps its body under a new name.
-- ---------------------------------------------------------------------------
alter function app.update_progress(uuid, uuid, integer, text, text, text)
  rename to update_progress_direct;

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
begin
  if exists (
    select 1
    from public.cells c
    join public.goal_nodes g on g.id = c.goal_node_id
    join public.goal_repeat_rules r on r.goal_node_id = g.id
    where c.id = p_cell_id and g.user_id = p_user_id
  ) then
    raise exception 'habit_progress_locked: this goal repeats; check a date instead'
      using errcode = '22023';
  end if;
  return app.update_progress_direct(
    p_user_id, p_cell_id, p_progress_pct, p_status, p_note, p_source
  );
end;
$$;

-- A goal that gets a goal under it is calculated from its children (PRD
-- 4.4-3), so it stops being a habit. Its checks stay as history.
create function app.goal_nodes_drop_parent_habit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.goal_repeat_rules r where r.goal_node_id = new.parent_goal_id;
  return new;
end;
$$;

create trigger goal_nodes_drop_parent_habit
  after insert on public.goal_nodes
  for each row
  when (new.parent_goal_id is not null)
  execute function app.goal_nodes_drop_parent_habit();

-- ---------------------------------------------------------------------------
-- Public API for signed-in users (web, mobile, widget).
-- ---------------------------------------------------------------------------
create function public.set_goal_repeat(
  p_goal_id uuid,
  p_rule jsonb,
  p_effective_from date default null,
  p_source text default 'app'
)
returns public.goal_nodes
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 'mcp' marks changes made by an AI agent; only the MCP server may use it.
  if p_source = 'mcp' then
    raise exception 'invalid_source: mcp is reserved for the MCP server' using errcode = '22023';
  end if;
  return app.set_goal_repeat((select auth.uid()), p_goal_id, p_rule, p_effective_from, p_source);
end;
$$;

create function public.set_habit_check(
  p_goal_id uuid,
  p_date date,
  p_checked boolean default true,
  p_source text default 'app'
)
returns public.goal_nodes
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_source = 'mcp' then
    raise exception 'invalid_source: mcp is reserved for the MCP server' using errcode = '22023';
  end if;
  return app.set_habit_check((select auth.uid()), p_goal_id, p_date, p_checked, p_source);
end;
$$;

revoke execute on all functions in schema app from public;
revoke execute on function
  public.set_goal_repeat(uuid, jsonb, date, text),
  public.set_habit_check(uuid, date, boolean, text)
from public, anon;

grant execute on function
  public.set_goal_repeat(uuid, jsonb, date, text),
  public.set_habit_check(uuid, date, boolean, text)
to authenticated, service_role;
