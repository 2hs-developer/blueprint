-- The new first flow needs an agreement to the current text, not to any text.
--
--   1. app.current_terms_version  the one place in the database that says which
--                                 text is current: TERMS_VERSION in
--                                 packages/shared-types. A test compares them
--   2. agree_to_terms             refuses every other version
--   3. plan_make_begin            no_consent unless the recorded version is it
--   4. start_plan                 the same, before a plan is made
--
-- To change the text: raise TERMS_VERSION and replace function 1 in a new
-- migration, then deploy make-plan and the screens with it. An app that still
-- has the older text cannot agree or start until it is updated.
--
-- No row changes. create_board, the MCP functions and every plan that exists
-- ask for no agreement, as before. Signatures and grants stay as they are.

-- ---------------------------------------------------------------------------
-- 1. The current text, and whether someone agreed to it
-- ---------------------------------------------------------------------------
create function app.current_terms_version()
returns text
language sql
stable
set search_path = ''
as $$
  select '2026-12-26'::text;
$$;

create function app.agreed_to_current_terms(p_user_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.user_id = p_user_id
      and p.agreed_at is not null
      and p.agreed_version = app.current_terms_version()
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. agree_to_terms. Same body as 20261226001000 but for the check.
-- ---------------------------------------------------------------------------
create or replace function public.agree_to_terms(p_version text)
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
  if v_version <> app.current_terms_version() then
    raise exception 'invalid_version: this is not the current text' using errcode = '22023';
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

-- ---------------------------------------------------------------------------
-- 3. plan_make_begin. Same body as 20261226001000 but for the agreement.
--    p_agreed stays for the callers and decides nothing any more: only what
--    agree_to_terms recorded counts, so making and starting ask for the same.
-- ---------------------------------------------------------------------------
create or replace function public.plan_make_begin(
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

  if not app.agreed_to_current_terms(p_user_id) then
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

-- ---------------------------------------------------------------------------
-- 4. start_plan. Same body as 20261226001200 but for the agreement. A repeat
--    of a start that worked still gets its plan: nothing is made by it.
-- ---------------------------------------------------------------------------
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
    if not app.agreed_to_current_terms(v_user_id) then
      raise exception 'no_consent: agree to the current terms first' using errcode = '42501';
    end if;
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

revoke execute on all functions in schema app from public;
