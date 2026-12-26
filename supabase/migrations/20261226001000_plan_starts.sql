-- Blueprint — a plan before it starts (flow 1, D-52, D-55, D-59, D-63)
--
-- Between the first line and "이 3개로 시작하기" nothing is a plan yet, but
-- nothing may be lost either. One row per person holds it.
--
--   1. plan_starts          line, year, AI draft, picks, change id, state of
--                           making. Gone when the plan starts, when the
--                           account is deleted, and after 7 days untouched
--   2. profiles.agreed_at   when the person agreed to the required terms, by
--                           the server's clock; agree_to_terms() writes it
--   3. plan_make_begin/end  the make-plan Edge Function's two steps (service
--                           role only): decide whether the AI is called at all,
--                           then keep its answer, whoever is still watching
--   4. account_delete_data  also removes the row
--
-- Additive: no existing row, function or argument changes. The apps deployed
-- before this migration never touch the new table.
--
-- Contract: docs/design/flows/1-start-build.md. The shape of draft and picks
-- is PlanDraftSchema in packages/shared-types.

-- Give up instead of making everyone wait behind this file for a busy table.
-- Nothing is applied then; run it again.
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. The store
-- ---------------------------------------------------------------------------
create table public.plan_starts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- The person's own words, as last sent to be made into a plan.
  line text not null check (char_length(line) <= 200),
  year integer not null check (year between 2000 and 2100),
  -- What to look at and change before starting. It stays while a new one is
  -- being made, and is replaced only by a new draft.
  draft jsonb check (jsonb_typeof(draft) = 'object' and octet_length(draft::text) <= 100000),
  -- What the draft was made from. Apart from draft, which its owner may write,
  -- so that saving a change never makes the same words cost another AI call.
  draft_line text,
  draft_year integer,
  -- Ids of the items chosen to start with.
  picks jsonb not null default '[]'::jsonb
    check (jsonb_typeof(picks) = 'array' and octet_length(picks::text) <= 10000),
  -- Sent to start_plan: the same id never makes a second plan.
  change_id uuid not null default gen_random_uuid(),
  making text not null default 'making'
    check (making in ('making', 'ready', 'unclear', 'failed', 'limited')),
  make_id uuid not null default gen_random_uuid(),
  making_since timestamptz not null default now(),
  -- Failures in a row.
  fails integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint plan_starts_ready_has_draft check (making <> 'ready' or draft is not null)
);

create index plan_starts_updated_idx on public.plan_starts (updated_at);

create trigger plan_starts_set_updated_at before update on public.plan_starts
  for each row execute function app.set_updated_at();

alter table public.plan_starts enable row level security;

-- A row past its 7 days is already gone for its owner, removed or not.
create policy plan_starts_select_own on public.plan_starts for select to authenticated
  using (user_id = (select auth.uid()) and updated_at > now() - interval '7 days');
create policy plan_starts_update_own on public.plan_starts for update to authenticated
  using (user_id = (select auth.uid()) and updated_at > now() - interval '7 days')
  with check (user_id = (select auth.uid()));
create policy plan_starts_delete_own on public.plan_starts for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.plan_starts from anon, authenticated;
-- Only what the person edits before starting. The rest is written below.
grant select, delete on public.plan_starts to authenticated;
grant update (draft, picks) on public.plan_starts to authenticated;
grant all on public.plan_starts to service_role;

-- There is no scheduled job: every step of this flow removes a few old rows,
-- of any user. Skips rows another call is removing instead of waiting.
create function app.clear_old_plan_starts()
returns void
language sql
set search_path = ''
as $$
  delete from public.plan_starts p
  using (
    select old.user_id
    from public.plan_starts old
    where old.updated_at < now() - interval '7 days'
    order by old.updated_at
    limit 50
    for update skip locked
  ) expired
  where p.user_id = expired.user_id;
$$;

-- ---------------------------------------------------------------------------
-- 2. Agreement. Nobody can write the two columns directly: insert was granted
--    on the whole table, so it is granted again column by column.
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column agreed_at timestamptz,
  add column agreed_version text check (char_length(agreed_version) between 1 and 40);

revoke insert on public.profiles from authenticated;
grant insert (
  user_id, role, planning_style, review_cadence, theme_mode, onboarded_at,
  reminders_enabled, reminder_quiet_start_min, reminder_quiet_end_min, reminder_daily_max,
  created_at, updated_at
) on public.profiles to authenticated;

-- Records the agreement and makes the profile with its defaults when there is
-- none (onboarded_at included, so nobody is sent to the three questions).
-- Agreeing to the same version again keeps the first time.
create function public.agree_to_terms(p_version text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_version text := btrim(coalesce(p_version, ''));
  v_profile public.profiles;
begin
  if v_user_id is null then
    raise exception 'not_authenticated: sign in first' using errcode = '28000';
  end if;
  if char_length(v_version) not between 1 and 40 then
    raise exception 'invalid_version: say which version was agreed to' using errcode = '22023';
  end if;
  insert into public.profiles as p (user_id, onboarded_at, agreed_at, agreed_version)
  values (v_user_id, now(), now(), v_version)
  on conflict (user_id) do update
  set onboarded_at = coalesce(p.onboarded_at, now()),
      agreed_at = case when p.agreed_version = v_version then p.agreed_at else now() end,
      agreed_version = v_version
  returning p.* into v_profile;
  return v_profile;
end;
$$;

revoke execute on function public.agree_to_terms(text) from public, anon;
grant execute on function public.agree_to_terms(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Making. The Edge Function calls begin, then the AI only on 'go', then
--    end. Checks of the text (length, distress, meaning) come before begin and
--    live in packages/core.
--
--    begin answers { result, ... }:
--      go               call the AI. make_id goes to plan_make_end; last_ask is
--                       true when "what do you mean?" was asked before: make a
--                       plan from what there is
--      ready            this line and year already have their draft; nothing is
--                       spent
--      making           this line and year are being made right now
--      limited          today's number is used up. The line is kept
--      no_consent       the required terms are not agreed to. Nothing is kept
--      too_many_boards  no room for another plan. Nothing is spent
--
--    p_agreed is for people who signed up before agreed_at existed: the
--    function reads the time of agreement from their verified account.
-- ---------------------------------------------------------------------------
create function public.plan_make_begin(
  p_user_id uuid,
  p_line text,
  p_year integer,
  p_agreed boolean default false,
  p_limit integer default 10,
  p_global_limit integer default 1000
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line text := btrim(coalesce(p_line, ''));
  v_row public.plan_starts;
  v_making text := 'making';
begin
  if p_user_id is null then
    raise exception 'user_required' using errcode = '22023';
  end if;
  if char_length(v_line) not between 4 and 200 then
    raise exception 'invalid_line: 4 to 200 characters' using errcode = '22023';
  end if;
  -- One step per user at a time, so two taps cannot both call the AI.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 30));
  perform app.clear_old_plan_starts();

  if not coalesce(p_agreed, false) and not exists (
    select 1 from public.profiles p where p.user_id = p_user_id and p.agreed_at is not null
  ) then
    return jsonb_build_object('result', 'no_consent');
  end if;

  delete from public.plan_starts p
  where p.user_id = p_user_id and p.updated_at < now() - interval '7 days';
  select p.* into v_row from public.plan_starts p where p.user_id = p_user_id for update;

  if v_row.draft is not null and v_row.draft_line = v_line and v_row.draft_year = p_year then
    update public.plan_starts p
    set line = v_line, year = p_year, making = 'ready', make_id = gen_random_uuid(), fails = 0
    where p.user_id = p_user_id;
    return jsonb_build_object('result', 'ready');
  end if;
  -- The function gives up after 25 seconds; after 60 nobody is working on it.
  if v_row.making = 'making' and v_row.line = v_line and v_row.year = p_year
    and v_row.making_since > now() - interval '60 seconds' then
    return jsonb_build_object('result', 'making');
  end if;
  if (select count(*) from public.boards b where b.user_id = p_user_id) >= 50 then
    return jsonb_build_object('result', 'too_many_boards');
  end if;
  if not public.ai_claim_draft(p_user_id, p_limit, interval '1 day', p_global_limit) then
    v_making := 'limited';
  end if;

  insert into public.plan_starts as p (user_id, line, year, making)
  values (p_user_id, v_line, p_year, v_making)
  on conflict (user_id) do update
  set line = v_line, year = p_year, making = v_making, make_id = gen_random_uuid(),
      making_since = now()
  returning p.make_id into v_row.make_id;

  if v_making = 'limited' then
    return jsonb_build_object('result', 'limited');
  end if;
  return jsonb_build_object(
    'result', 'go', 'make_id', v_row.make_id,
    'last_ask', coalesce(v_row.making = 'unclear', false)
  );
end;
$$;

-- p_result: ready (with p_draft and p_picks), unclear, failed, limited, or
-- care: the words need a person, not a plan, so they are not kept.
-- Returns false, and keeps nothing, when a later line took over meanwhile.
create function public.plan_make_end(
  p_user_id uuid,
  p_make_id uuid,
  p_result text,
  p_draft jsonb default null,
  p_picks jsonb default '[]'::jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.plan_starts;
begin
  if p_result is null or p_result not in ('ready', 'unclear', 'failed', 'limited', 'care') then
    raise exception 'invalid_result: %', p_result using errcode = '22023';
  end if;
  if p_result = 'ready' and p_draft is null then
    raise exception 'invalid_result: ready needs a draft' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 30));
  select p.* into v_row from public.plan_starts p
  where p.user_id = p_user_id and p.make_id = p_make_id and p.making = 'making'
  for update;
  if v_row.user_id is null then
    return false;
  end if;

  if p_result = 'care' then
    if v_row.draft is null then
      delete from public.plan_starts p where p.user_id = p_user_id;
    else
      update public.plan_starts p
      set line = coalesce(p.draft_line, ''), year = coalesce(p.draft_year, p.year),
          making = 'ready'
      where p.user_id = p_user_id;
    end if;
    return true;
  end if;

  update public.plan_starts p
  set making = p_result,
      draft_line = case when p_result = 'ready' then v_row.line else p.draft_line end,
      draft_year = case when p_result = 'ready' then v_row.year else p.draft_year end,
      -- The words again, for the screen.
      draft = case when p_result = 'ready'
        then p_draft || jsonb_build_object('line', v_row.line) else p.draft end,
      picks = case when p_result = 'ready' then coalesce(p_picks, '[]'::jsonb) else p.picks end,
      fails = case when p_result = 'failed' then p.fails + 1 else 0 end
  where p.user_id = p_user_id;
  return true;
end;
$$;

revoke execute on function
  public.plan_make_begin(uuid, text, integer, boolean, integer, integer),
  public.plan_make_end(uuid, uuid, text, jsonb, jsonb)
from public, anon, authenticated;
grant execute on function
  public.plan_make_begin(uuid, text, integer, boolean, integer, integer),
  public.plan_make_end(uuid, uuid, text, jsonb, jsonb)
to service_role;

-- ---------------------------------------------------------------------------
-- 4. Account deletion: same body as 20261226000900 plus the row.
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

  delete from public.plan_starts where user_id = p_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('plan_starts', v_n);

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
