-- Restrict the whole project to an explicit allowlist of emails (Rashmi and Harsh).
-- The table has RLS enabled and NO policies, so the browser (anon/authenticated roles) can never read or edit it.
-- Manage it from the Supabase SQL editor only:
--   insert into public.allowed_emails (email) values ('rashmi@example.com'), ('harsh@example.com');

create table public.allowed_emails (
  email text primary key check (email = lower(email))
);
alter table public.allowed_emails enable row level security;
revoke all on public.allowed_emails from anon, authenticated;

create or replace function public.enforce_allowlist() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.allowed_emails where email = lower(new.email)) then
    raise exception 'This email is not authorized for Life OS';
  end if;
  return new;
end $$;

-- Fires before any new auth user is created (sign-up, invite or dashboard "Add user").
create trigger enforce_allowlist before insert on auth.users
  for each row execute function public.enforce_allowlist();
