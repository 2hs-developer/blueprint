-- Blueprint — initial schema (issue #2, PRD 4.1 ~ 4.3)
--
-- Shape of the data
--   goal_nodes / goal_relations  canonical Goal Graph. No view coordinates.
--   board_views                  rendering lenses. Switching a view adds or
--                                selects a row here; goal data never moves.
--   boards                       plan container (year, archive).
--   cells                        mandalart View #1 projection of goal_nodes.
--                                Owns only the 3x3 coordinates (level,
--                                parent_cell_id, position_index); every other
--                                value is a copy of its goal node.
--
-- Write path (PRD 3)
--   Clients never write goal_nodes, cells or progress_logs directly. The
--   functions in 20261223000100_write_functions.sql write the goal node,
--   recalculate parent progress (PRD 4.4), sync the cell and add the log
--   row in one transaction. Row level security below allows SELECT only on
--   those three tables.
--
-- Column names and value sets match packages/shared-types/src/tables.ts.

-- Private schema for helper functions. Not exposed through the API.
create schema if not exists app;
revoke all on schema app from public;

create function app.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- boards — plan container
-- ---------------------------------------------------------------------------
create table public.boards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  year integer not null check (year between 2000 and 2100),
  period_start date,
  period_end date,
  theme_color text check (theme_color ~ '^#[0-9a-fA-F]{6}$'),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint boards_period_order check (
    period_start is null or period_end is null or period_start <= period_end
  ),
  -- Lets child tables prove that their user_id is the board owner.
  constraint boards_id_user_key unique (id, user_id)
);

create index boards_user_archived_idx on public.boards (user_id, is_archived, year desc);

-- ---------------------------------------------------------------------------
-- goal_nodes — canonical goals (view independent)
-- ---------------------------------------------------------------------------
create table public.goal_nodes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  board_id uuid not null,
  parent_goal_id uuid,
  level text not null check (level in ('core', 'sub', 'action')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  memo text check (char_length(memo) <= 5000),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  progress_pct integer not null default 0 check (progress_pct between 0 and 100),
  target_date date,
  period text check (period in ('year', 'half', 'quarter', 'month', 'week', 'day')),
  color text check (color ~ '^#[0-9a-fA-F]{6}$'),
  -- Ordering hint among siblings. Not a view coordinate.
  position_index integer not null default 0 check (position_index >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text not null default 'user' check (updated_by in ('user', 'ai_mcp')),
  constraint goal_nodes_id_board_key unique (id, board_id),
  constraint goal_nodes_board_owner_fkey foreign key (board_id, user_id)
    references public.boards (id, user_id) on delete cascade,
  -- A parent always lives on the same board.
  constraint goal_nodes_parent_fkey foreign key (parent_goal_id, board_id)
    references public.goal_nodes (id, board_id) on delete cascade,
  constraint goal_nodes_core_has_no_parent check ((level = 'core') = (parent_goal_id is null)),
  -- PRD 4.4-6: done <=> 100, todo => 0.
  constraint goal_nodes_done_is_100 check ((status = 'done') = (progress_pct = 100)),
  constraint goal_nodes_todo_is_0 check (status <> 'todo' or progress_pct = 0)
);

create unique index goal_nodes_one_core_per_board on public.goal_nodes (board_id)
  where level = 'core';
create index goal_nodes_board_level_idx on public.goal_nodes (board_id, level);
create index goal_nodes_parent_idx on public.goal_nodes (parent_goal_id, position_index);
create index goal_nodes_user_idx on public.goal_nodes (user_id);

-- ---------------------------------------------------------------------------
-- goal_relations — cross links between goals (view independent)
-- The hierarchy itself lives in goal_nodes.parent_goal_id.
-- ---------------------------------------------------------------------------
create table public.goal_relations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  board_id uuid not null,
  source_goal_id uuid not null,
  target_goal_id uuid not null,
  relation_type text not null check (
    relation_type in ('parent_child', 'depends_on', 'aligns_with', 'blocks', 'related_to')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint goal_relations_board_owner_fkey foreign key (board_id, user_id)
    references public.boards (id, user_id) on delete cascade,
  constraint goal_relations_source_fkey foreign key (source_goal_id, board_id)
    references public.goal_nodes (id, board_id) on delete cascade,
  constraint goal_relations_target_fkey foreign key (target_goal_id, board_id)
    references public.goal_nodes (id, board_id) on delete cascade,
  constraint goal_relations_not_self check (source_goal_id <> target_goal_id),
  constraint goal_relations_unique unique (source_goal_id, target_goal_id, relation_type)
);

create index goal_relations_board_idx on public.goal_relations (board_id);
create index goal_relations_target_idx on public.goal_relations (target_goal_id);

-- ---------------------------------------------------------------------------
-- board_views — rendering lenses
-- ---------------------------------------------------------------------------
create table public.board_views (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null,
  user_id uuid not null,
  view_type text not null check (
    view_type in (
      'mandalart', 'quarterly_roadmap', 'monthly_roadmap', 'okr',
      'eisenhower', 'routine_table', 'mindmap'
    )
  ),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  is_default boolean not null default false,
  -- View specific layout. Mandalart slots are stored in `cells`, so its
  -- config stays empty in Phase 1.
  config jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint board_views_id_board_key unique (id, board_id),
  constraint board_views_board_owner_fkey foreign key (board_id, user_id)
    references public.boards (id, user_id) on delete cascade
);

create unique index board_views_one_default_per_board on public.board_views (board_id)
  where is_default;
create index board_views_board_type_idx on public.board_views (board_id, view_type);
create index board_views_user_idx on public.board_views (user_id);

-- ---------------------------------------------------------------------------
-- cells — mandalart View #1 projection (73 cells: 1 core + 8 sub + 64 action)
-- An empty square has no row; packages/core fills the gaps when rendering.
-- ---------------------------------------------------------------------------
create table public.cells (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards (id) on delete cascade,
  goal_node_id uuid not null,
  level text not null check (level in ('core', 'sub', 'action')),
  parent_cell_id uuid,
  -- Position inside a 3x3 block, row-major. 4 is the center.
  position_index integer not null check (position_index between 0 and 8),
  -- Copies of the goal node, refreshed by the write functions.
  title text not null,
  memo text,
  color text,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  progress_pct integer not null default 0 check (progress_pct between 0 and 100),
  target_date date,
  updated_at timestamptz not null default now(),
  updated_by text not null default 'user' check (updated_by in ('user', 'ai_mcp')),
  constraint cells_id_board_key unique (id, board_id),
  constraint cells_goal_node_key unique (goal_node_id),
  constraint cells_goal_node_fkey foreign key (goal_node_id, board_id)
    references public.goal_nodes (id, board_id) on delete cascade,
  constraint cells_parent_fkey foreign key (parent_cell_id, board_id)
    references public.cells (id, board_id) on delete cascade,
  constraint cells_core_has_no_parent check ((level = 'core') = (parent_cell_id is null)),
  -- The center belongs to the core goal; children use the eight slots around it.
  constraint cells_core_is_center check ((level = 'core') = (position_index = 4))
);

create unique index cells_one_core_per_board on public.cells (board_id) where level = 'core';
create unique index cells_slot_unique on public.cells (parent_cell_id, position_index)
  where parent_cell_id is not null;
create index cells_board_level_idx on public.cells (board_id, level);

-- ---------------------------------------------------------------------------
-- progress_logs — history of direct progress changes. Append-only.
-- ---------------------------------------------------------------------------
create table public.progress_logs (
  id uuid primary key default gen_random_uuid(),
  cell_id uuid references public.cells (id) on delete set null,
  goal_node_id uuid not null references public.goal_nodes (id) on delete cascade,
  delta_note text check (char_length(delta_note) <= 2000),
  previous_pct integer not null check (previous_pct between 0 and 100),
  new_pct integer not null check (new_pct between 0 and 100),
  source text not null check (source in ('app', 'web', 'widget', 'mcp')),
  logged_at timestamptz not null default now()
);

create index progress_logs_goal_logged_idx on public.progress_logs (goal_node_id, logged_at desc);
create index progress_logs_cell_idx on public.progress_logs (cell_id);

-- ---------------------------------------------------------------------------
-- profiles — onboarding answers and theme mode (S-08). No sensitive data.
-- No row means the user has not finished onboarding.
-- ---------------------------------------------------------------------------
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'employee' check (
    role in ('employee', 'student', 'freelancer', 'founder', 'other')
  ),
  planning_style text not null default 'step_by_step' check (
    planning_style in ('big_picture', 'step_by_step', 'daily_routine')
  ),
  review_cadence text not null default 'weekly' check (
    review_cadence in ('daily', 'weekly', 'monthly')
  ),
  theme_mode text not null default 'system' check (theme_mode in ('system', 'light', 'dark')),
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- reminders — contextual reminders
-- ---------------------------------------------------------------------------
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  board_id uuid not null,
  cell_id uuid,
  goal_node_id uuid,
  cadence text not null default 'contextual' check (
    cadence in ('weekly', 'monthly', 'contextual')
  ),
  message text not null check (char_length(btrim(message)) between 1 and 1000),
  reason_context text check (char_length(reason_context) <= 2000),
  scheduled_for timestamptz not null,
  status text not null default 'pending' check (
    status in ('pending', 'sent', 'accepted', 'dismissed')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reminders_board_owner_fkey foreign key (board_id, user_id)
    references public.boards (id, user_id) on delete cascade,
  constraint reminders_cell_fkey foreign key (cell_id, board_id)
    references public.cells (id, board_id) on delete set null (cell_id),
  constraint reminders_goal_fkey foreign key (goal_node_id, board_id)
    references public.goal_nodes (id, board_id) on delete cascade
);

create index reminders_user_status_idx on public.reminders (user_id, status, scheduled_for);
create index reminders_board_idx on public.reminders (board_id);
create index reminders_goal_idx on public.reminders (goal_node_id);

-- A reminder addressed by cell also keeps the view independent goal id.
create function app.reminders_fill_goal()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_goal_id uuid;
begin
  if new.cell_id is null then
    return new;
  end if;
  select c.goal_node_id into v_goal_id
  from public.cells c
  where c.id = new.cell_id and c.board_id = new.board_id;
  if v_goal_id is null then
    raise exception 'cell_not_found: cell does not belong to this board';
  end if;
  if new.goal_node_id is null then
    new.goal_node_id = v_goal_id;
  elsif new.goal_node_id <> v_goal_id then
    raise exception 'goal_mismatch: cell_id and goal_node_id point to different goals';
  end if;
  return new;
end;
$$;

create trigger reminders_fill_goal
  before insert or update of cell_id, goal_node_id, board_id on public.reminders
  for each row execute function app.reminders_fill_goal();

-- ---------------------------------------------------------------------------
-- mcp_tokens — AI agent tokens. Only the hash is stored.
-- ---------------------------------------------------------------------------
create table public.mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 100),
  token_hash text not null unique check (char_length(token_hash) > 0),
  scopes text[] not null default '{}',
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);

create index mcp_tokens_user_idx on public.mcp_tokens (user_id);

-- ---------------------------------------------------------------------------
-- Phase 2 placeholders (PRD 4.2). Tables only; no feature uses them yet.
-- Clients can read their own rows; only the server writes.
-- ---------------------------------------------------------------------------
create table public.entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tier text not null default 'free' check (tier in ('free', 'plus', 'pro')),
  feature_key text check (char_length(feature_key) > 0),
  feature_flags jsonb check (jsonb_typeof(feature_flags) = 'object'),
  source text not null check (source in ('subscription', 'one_time', 'promo', 'trial')),
  status text not null default 'active' check (status in ('active', 'expired', 'revoked')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  metadata jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);

create index entitlements_user_status_idx on public.entitlements (user_id, status);

create table public.print_exports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  board_id uuid not null,
  view_id uuid,
  export_type text not null check (export_type in ('pdf', 'png')),
  preset text not null check (
    preset in (
      'a4', 'a3', 'poster', 'diary_insert',
      'wallpaper_phone', 'wallpaper_tablet', 'retrospective_poster'
    )
  ),
  include_qr boolean not null default false,
  qr_target_url text,
  status text not null default 'queued' check (status in ('queued', 'ready', 'failed', 'expired')),
  storage_path text,
  entitlement_id uuid references public.entitlements (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  constraint print_exports_board_owner_fkey foreign key (board_id, user_id)
    references public.boards (id, user_id) on delete cascade,
  constraint print_exports_view_fkey foreign key (view_id, board_id)
    references public.board_views (id, board_id) on delete set null (view_id)
);

create index print_exports_user_idx on public.print_exports (user_id, created_at desc);
create index print_exports_board_idx on public.print_exports (board_id);

create table public.share_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  board_id uuid not null,
  view_id uuid,
  token_hash text not null unique check (char_length(token_hash) > 0),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint share_tokens_board_owner_fkey foreign key (board_id, user_id)
    references public.boards (id, user_id) on delete cascade,
  constraint share_tokens_view_fkey foreign key (view_id, board_id)
    references public.board_views (id, board_id) on delete set null (view_id)
);

create index share_tokens_user_idx on public.share_tokens (user_id);
create index share_tokens_board_idx on public.share_tokens (board_id);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create trigger boards_set_updated_at before update on public.boards
  for each row execute function app.set_updated_at();
create trigger goal_nodes_set_updated_at before update on public.goal_nodes
  for each row execute function app.set_updated_at();
create trigger goal_relations_set_updated_at before update on public.goal_relations
  for each row execute function app.set_updated_at();
create trigger board_views_set_updated_at before update on public.board_views
  for each row execute function app.set_updated_at();
create trigger cells_set_updated_at before update on public.cells
  for each row execute function app.set_updated_at();
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function app.set_updated_at();
create trigger reminders_set_updated_at before update on public.reminders
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security — every table. A user reaches only their own rows.
-- ---------------------------------------------------------------------------
alter table public.boards enable row level security;
alter table public.goal_nodes enable row level security;
alter table public.goal_relations enable row level security;
alter table public.board_views enable row level security;
alter table public.cells enable row level security;
alter table public.progress_logs enable row level security;
alter table public.profiles enable row level security;
alter table public.reminders enable row level security;
alter table public.mcp_tokens enable row level security;
alter table public.entitlements enable row level security;
alter table public.print_exports enable row level security;
alter table public.share_tokens enable row level security;

-- boards: created through create_board() / duplicate_board() only, so that a
-- board always has its core goal and default view.
create policy boards_select_own on public.boards for select to authenticated
  using (user_id = (select auth.uid()));
create policy boards_update_own on public.boards for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy boards_delete_own on public.boards for delete to authenticated
  using (user_id = (select auth.uid()));

-- goal_nodes, cells, progress_logs: read only. Writes go through functions.
create policy goal_nodes_select_own on public.goal_nodes for select to authenticated
  using (user_id = (select auth.uid()));

create policy cells_select_own on public.cells for select to authenticated
  using (
    exists (
      select 1 from public.boards b
      where b.id = cells.board_id and b.user_id = (select auth.uid())
    )
  );

create policy progress_logs_select_own on public.progress_logs for select to authenticated
  using (
    exists (
      select 1 from public.goal_nodes g
      where g.id = progress_logs.goal_node_id and g.user_id = (select auth.uid())
    )
  );

-- goal_relations: the composite foreign keys keep both goals on the user's board.
create policy goal_relations_select_own on public.goal_relations for select to authenticated
  using (user_id = (select auth.uid()));
create policy goal_relations_insert_own on public.goal_relations for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy goal_relations_update_own on public.goal_relations for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy goal_relations_delete_own on public.goal_relations for delete to authenticated
  using (user_id = (select auth.uid()));

create policy board_views_select_own on public.board_views for select to authenticated
  using (user_id = (select auth.uid()));
create policy board_views_insert_own on public.board_views for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy board_views_update_own on public.board_views for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy board_views_delete_own on public.board_views for delete to authenticated
  using (user_id = (select auth.uid()));

create policy profiles_select_own on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy profiles_insert_own on public.profiles for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy reminders_select_own on public.reminders for select to authenticated
  using (user_id = (select auth.uid()));
create policy reminders_insert_own on public.reminders for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy reminders_update_own on public.reminders for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy reminders_delete_own on public.reminders for delete to authenticated
  using (user_id = (select auth.uid()));

create policy mcp_tokens_select_own on public.mcp_tokens for select to authenticated
  using (user_id = (select auth.uid()));
create policy mcp_tokens_insert_own on public.mcp_tokens for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy mcp_tokens_update_own on public.mcp_tokens for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy mcp_tokens_delete_own on public.mcp_tokens for delete to authenticated
  using (user_id = (select auth.uid()));

-- Phase 2 placeholders: read own rows. Entitlements are decided on the server,
-- so clients can never grant themselves access.
create policy entitlements_select_own on public.entitlements for select to authenticated
  using (user_id = (select auth.uid()));
create policy print_exports_select_own on public.print_exports for select to authenticated
  using (user_id = (select auth.uid()));
create policy share_tokens_select_own on public.share_tokens for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Privileges. Start from nothing, then grant exactly what a signed-in user
-- may do. Signed-out visitors (anon) get nothing.
-- ---------------------------------------------------------------------------
revoke all on
  public.boards, public.goal_nodes, public.goal_relations, public.board_views,
  public.cells, public.progress_logs, public.profiles, public.reminders,
  public.mcp_tokens, public.entitlements, public.print_exports, public.share_tokens
from anon, authenticated;

grant select on
  public.boards, public.goal_nodes, public.goal_relations, public.board_views,
  public.cells, public.progress_logs, public.profiles, public.reminders,
  public.mcp_tokens, public.entitlements, public.print_exports, public.share_tokens
to authenticated;

grant update (title, year, period_start, period_end, theme_color, is_archived), delete
  on public.boards to authenticated;
grant insert, delete on public.goal_relations to authenticated;
grant update (relation_type) on public.goal_relations to authenticated;
grant insert, delete on public.board_views to authenticated;
grant update (title, is_default, config) on public.board_views to authenticated;
grant insert on public.profiles to authenticated;
grant update (role, planning_style, review_cadence, theme_mode, onboarded_at)
  on public.profiles to authenticated;
grant insert, delete on public.reminders to authenticated;
grant update (cadence, message, reason_context, scheduled_for, status)
  on public.reminders to authenticated;
grant insert, delete on public.mcp_tokens to authenticated;
grant update (label) on public.mcp_tokens to authenticated;

grant all on
  public.boards, public.goal_nodes, public.goal_relations, public.board_views,
  public.cells, public.progress_logs, public.profiles, public.reminders,
  public.mcp_tokens, public.entitlements, public.print_exports, public.share_tokens
to service_role;
