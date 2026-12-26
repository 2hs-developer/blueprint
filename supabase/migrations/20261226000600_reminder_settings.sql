-- Blueprint — the user's reminder choices (issue #5, REQ-16)
--
-- Reminders themselves already have a table. What was missing is the consent:
-- REQ-16-1 says they stay off until the user turns them on, and nothing
-- stored that. The choices are columns of public.profiles, so the row's RLS
-- policies (own row only) and account deletion cover them unchanged.
--
-- Additive: existing profiles keep every value and get the defaults, which
-- means off. The defaults are repeated in DEFAULT_REMINDER_SETTINGS
-- (packages/shared-types); keep both in step.

alter table public.profiles
  add column reminders_enabled boolean not null default false,
  -- Minutes after local midnight, 0-1439. The span may cross midnight; the
  -- same start and end means no quiet hours.
  add column reminder_quiet_start_min smallint not null default 1260
    check (reminder_quiet_start_min between 0 and 1439),
  add column reminder_quiet_end_min smallint not null default 480
    check (reminder_quiet_end_min between 0 and 1439),
  add column reminder_daily_max smallint not null default 1
    check (reminder_daily_max between 1 and 3);

-- Updates on profiles are granted column by column. Insert and select are
-- table-wide already; signed-out visitors still have nothing.
grant update (
  reminders_enabled, reminder_quiet_start_min, reminder_quiet_end_min, reminder_daily_max
) on public.profiles to authenticated;
