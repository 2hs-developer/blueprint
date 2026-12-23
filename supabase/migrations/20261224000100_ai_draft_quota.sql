-- Blueprint — per-user limit for in-app AI drafts (issue #8, PRD 5.3)
--
-- The free LLM tier has a small daily budget shared by all users, so each
-- user gets a fixed number of drafts per day. Only the Edge Function (service
-- role) records and counts requests; users can read their own rows.

create table public.ai_draft_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index ai_draft_requests_user_time on public.ai_draft_requests (user_id, created_at desc);

alter table public.ai_draft_requests enable row level security;

create policy ai_draft_requests_select_own on public.ai_draft_requests for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.ai_draft_requests from anon, authenticated;
grant select on public.ai_draft_requests to authenticated;

-- Records one request and returns true, or returns false when the user has
-- already used `p_limit` requests in the last `p_window`. One statement per
-- user at a time (advisory lock), so two parallel calls cannot both pass.
create function public.ai_claim_draft(
  p_user_id uuid,
  p_limit integer default 10,
  p_window interval default interval '1 day'
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_used integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 8));
  select count(*) into v_used
  from public.ai_draft_requests r
  where r.user_id = p_user_id and r.created_at > now() - p_window;
  if v_used >= p_limit then
    return false;
  end if;
  insert into public.ai_draft_requests (user_id) values (p_user_id);
  return true;
end;
$$;

revoke execute on function public.ai_claim_draft(uuid, integer, interval)
  from public, anon, authenticated;
grant execute on function public.ai_claim_draft(uuid, integer, interval) to service_role;
