-- Explicit table privileges for the signed-in role.
-- Newer Supabase projects do NOT auto-grant new public tables to API roles, which makes every request 403
-- ("permission denied"). Row Level Security still decides which rows each user can see or change.
-- Deliberately granted to nobody: allowed_emails (no client access at all), anon (no access to app data).

grant usage on schema public to anon, authenticated;

grant select on public.households, public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

grant select, insert, update, delete on
  public.goals, public.transactions, public.health_logs, public.habits, public.tasks,
  public.trips, public.journal_entries, public.accounts, public.holdings, public.liabilities,
  public.net_worth_snapshots, public.career_items, public.hobbies, public.notes
to authenticated;
