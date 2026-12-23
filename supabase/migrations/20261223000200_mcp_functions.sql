-- Blueprint — MCP server access (issue #3, PRD 5)
--
-- The MCP server holds the service key and never touches tables directly.
-- It calls the mcp_* functions below, always passing the user id that
-- mcp_authenticate() returned for the caller's token, so every query is
-- scoped to that user inside the database. Only service_role may execute
-- them. Writes reuse app.* from the previous migration with
-- updated_by = 'ai_mcp' and source = 'mcp'.
--
-- Tokens: the raw token is generated in the database, returned once and
-- stored only as a SHA-256 hash.

-- ---------------------------------------------------------------------------
-- Token scopes and issuing
-- ---------------------------------------------------------------------------
alter table public.mcp_tokens
  alter column scopes set default array['read', 'write']::text[],
  add constraint mcp_tokens_scopes_known check (scopes <@ array['read', 'write']::text[]),
  add constraint mcp_tokens_scopes_not_empty check (cardinality(scopes) > 0);

-- Clients no longer insert token rows themselves: they could only supply a
-- hash of a token they made up. Tokens come from create_mcp_token().
drop policy mcp_tokens_insert_own on public.mcp_tokens;
revoke insert on public.mcp_tokens from authenticated;

create function app.hash_token(p_token text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

create function app.issue_mcp_token(p_user_id uuid, p_label text, p_scopes text[])
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_label text := btrim(coalesce(p_label, ''));
  v_scopes text[] := coalesce(p_scopes, array['read', 'write']);
  -- Two random UUIDs: 244 random bits from the server's secure generator.
  v_token text := 'bp_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_id uuid;
  v_created_at timestamptz;
begin
  if p_user_id is null then
    raise exception 'not_authenticated: sign in first' using errcode = '28000';
  end if;
  if v_label = '' or char_length(v_label) > 100 then
    raise exception 'invalid_label: give the token a name of 1 to 100 characters'
      using errcode = '22023';
  end if;
  if cardinality(v_scopes) = 0 or not (v_scopes <@ array['read', 'write']) then
    raise exception 'invalid_scopes: use read and/or write' using errcode = '22023';
  end if;
  if (select count(*) from public.mcp_tokens t where t.user_id = p_user_id) >= 10 then
    raise exception 'too_many_tokens: delete a token before making a new one (limit 10)'
      using errcode = '22023';
  end if;

  insert into public.mcp_tokens (user_id, label, token_hash, scopes)
  values (p_user_id, v_label, app.hash_token(v_token), v_scopes)
  returning id, created_at into v_id, v_created_at;

  return jsonb_build_object(
    'id', v_id, 'label', v_label, 'scopes', v_scopes, 'created_at', v_created_at,
    'token', v_token
  );
end;
$$;

-- For signed-in users (settings screen, issue #7). The token is shown once.
create function public.create_mcp_token(
  p_label text,
  p_scopes text[] default array['read', 'write']
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select app.issue_mcp_token((select auth.uid()), p_label, p_scopes);
$$;

-- ---------------------------------------------------------------------------
-- Functions for the MCP server (service_role only)
-- ---------------------------------------------------------------------------

-- Resolves a token hash to its owner and records the use. Null when unknown.
create function public.mcp_authenticate(p_token_hash text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  with used as (
    update public.mcp_tokens t
    set last_used_at = now()
    where t.token_hash = p_token_hash
    returning t.id, t.user_id, t.scopes
  )
  select jsonb_build_object('token_id', u.id, 'user_id', u.user_id, 'scopes', u.scopes)
  from used u;
$$;

-- Issues a token for a given user (local test script only).
create function public.mcp_issue_token(p_user_id uuid, p_label text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select app.issue_mcp_token(p_user_id, p_label, array['read', 'write']);
$$;

create function public.mcp_list_boards(p_user_id uuid, p_include_archived boolean default false)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'title', b.title,
        'year', b.year,
        'is_archived', b.is_archived,
        'created_at', b.created_at,
        'updated_at', b.updated_at,
        'core_goal', core.title,
        'achievement_pct', coalesce(core.progress_pct, 0),
        'filled_cells', (select count(*) from public.cells c where c.board_id = b.id)
      )
      order by b.is_archived, b.year desc, b.created_at desc
    ),
    '[]'::jsonb
  )
  from public.boards b
  left join public.goal_nodes core on core.board_id = b.id and core.level = 'core'
  where b.user_id = p_user_id
    and (coalesce(p_include_archived, false) or not b.is_archived);
$$;

-- One board with its goals, mandalart cells and the last activity per goal.
create function public.mcp_get_board(p_user_id uuid, p_board_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.assert_board_owner(p_user_id, p_board_id);
  return (
    select jsonb_build_object(
      'board', to_jsonb(b),
      'goal_nodes', coalesce(
        (select jsonb_agg(to_jsonb(g)) from public.goal_nodes g where g.board_id = b.id),
        '[]'::jsonb
      ),
      'cells', coalesce(
        (select jsonb_agg(to_jsonb(c)) from public.cells c where c.board_id = b.id),
        '[]'::jsonb
      ),
      'last_activity', coalesce(
        (
          select jsonb_object_agg(x.goal_node_id, x.logged_at)
          from (
            select l.goal_node_id, max(l.logged_at) as logged_at
            from public.progress_logs l
            join public.goal_nodes g on g.id = l.goal_node_id
            where g.board_id = b.id
            group by l.goal_node_id
          ) x
        ),
        '{}'::jsonb
      )
    )
    from public.boards b
    where b.id = p_board_id
  );
end;
$$;

create function public.mcp_create_board(
  p_user_id uuid,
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
  select app.create_board(p_user_id, p_title, p_year, p_core_goal, p_sub_goals, 'ai_mcp');
$$;

create function public.mcp_upsert_cell(
  p_user_id uuid,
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
    p_user_id, p_board_id, p_cell_id, p_level, p_parent_id, p_position_index, p_fields, 'ai_mcp'
  );
$$;

create function public.mcp_update_progress(
  p_user_id uuid,
  p_cell_id uuid,
  p_progress_pct integer default null,
  p_status text default null,
  p_note text default null
)
returns public.cells
language sql
security definer
set search_path = ''
as $$
  select app.update_progress(p_user_id, p_cell_id, p_progress_pct, p_status, p_note, 'mcp');
$$;

create function public.mcp_create_reminder(
  p_user_id uuid,
  p_board_id uuid,
  p_cell_id uuid,
  p_message text,
  p_reason_context text,
  p_scheduled_for timestamptz
)
returns public.reminders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reminder public.reminders;
begin
  perform app.assert_board_owner(p_user_id, p_board_id);
  -- The reminders trigger checks the cell belongs to the board and fills
  -- goal_node_id.
  insert into public.reminders (
    user_id, board_id, cell_id, cadence, message, reason_context, scheduled_for, status
  )
  values (
    p_user_id, p_board_id, p_cell_id, 'contextual', p_message, p_reason_context,
    p_scheduled_for, 'pending'
  )
  returning * into v_reminder;
  return v_reminder;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema app from public;

do $$
declare
  v_function record;
begin
  for v_function in
    select p.oid::regprocedure as signature, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'mcp\_%' or p.proname = 'create_mcp_token')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated',
      v_function.signature);
    execute format('grant execute on function %s to service_role', v_function.signature);
    if v_function.proname = 'create_mcp_token' then
      execute format('grant execute on function %s to authenticated', v_function.signature);
    end if;
  end loop;
end;
$$;
