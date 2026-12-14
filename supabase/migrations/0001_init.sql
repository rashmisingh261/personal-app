-- Life OS: schema, row level security, helper functions.
-- Model: a "household" has up to 2 members. Every record belongs to one owner and is either
--   private  -> visible/editable only by the owner
--   shared   -> visible and editable by every household member (only the owner can delete
--               it or change its visibility)

create extension if not exists pgcrypto;

-- ───────────── households & profiles ─────────────
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique default encode(gen_random_bytes(5), 'hex'),
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  household_id uuid references public.households(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.households enable row level security;
alter table public.profiles enable row level security;

-- SECURITY DEFINER so policies can look up the caller's household without recursing into RLS.
create or replace function public.current_household() returns uuid
language sql stable security definer set search_path = public as $$
  select household_id from public.profiles where id = auth.uid()
$$;
revoke all on function public.current_household() from public, anon;
grant execute on function public.current_household() to authenticated;

create policy households_select on public.households for select to authenticated
  using (id = public.current_household());

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or household_id = public.current_household());

create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Users may only change their display name; household membership changes go through the RPCs below.
revoke update on public.profiles from authenticated, anon;
grant update (display_name) on public.profiles to authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), split_part(new.email, '@', 1)));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.create_household(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if (select household_id from profiles where id = auth.uid()) is not null then
    raise exception 'already in a household';
  end if;
  insert into households (name) values (coalesce(nullif(trim(p_name), ''), 'Our household')) returning id into hid;
  update profiles set household_id = hid where id = auth.uid();
  return hid;
end $$;

create or replace function public.join_household(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if (select household_id from profiles where id = auth.uid()) is not null then
    raise exception 'already in a household';
  end if;
  select id into hid from households where invite_code = lower(trim(p_code));
  if hid is null then raise exception 'invalid invite code'; end if;
  perform 1 from households where id = hid for update;  -- serialize concurrent joins so the cap holds
  if (select count(*) from profiles where household_id = hid) >= 2 then
    raise exception 'household is full';
  end if;
  update profiles set household_id = hid where id = auth.uid();
  return hid;
end $$;

revoke all on function public.create_household(text), public.join_household(text) from public, anon;
grant execute on function public.create_household(text), public.join_household(text) to authenticated;

-- ───────────── module tables ─────────────
-- Shared column set (repeated explicitly so each table is easy to read).

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '',
  category text not null default 'Personal',
  target_date date,
  progress int not null default 0 check (progress between 0 and 100),
  status text not null default 'active' check (status in ('active','paused','done'))
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  kind text not null check (kind in ('income','expense')),
  amount numeric(12,2) not null check (amount >= 0),
  category text not null default 'General',
  occurred_on date not null default current_date,
  note text not null default ''
);

create table public.health_logs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metric text not null check (metric in ('workout','weight','sleep','water','steps')),
  value numeric(10,2) not null check (value >= 0),
  logged_on date not null default current_date,
  note text not null default ''
);

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 200),
  target_per_week int not null default 7 check (target_per_week between 1 and 7),
  checkins date[] not null default '{}'
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  title text not null check (char_length(title) between 1 and 200),
  due_date date,
  priority text not null default 'medium' check (priority in ('low','medium','high')),
  status text not null default 'todo' check (status in ('todo','doing','done'))
);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  destination text not null check (char_length(destination) between 1 and 200),
  start_date date,
  end_date date,
  budget numeric(12,2) not null default 0 check (budget >= 0),
  status text not null default 'idea' check (status in ('idea','planned','booked','done')),
  notes text not null default ''
);

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '',
  mood int not null default 3 check (mood between 1 and 5),
  entry_date date not null default current_date
);

-- ───────────── guard trigger, indexes, RLS (applied uniformly) ─────────────
create or replace function public.guard_row() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    -- Force ownership/household from the session so clients can't spoof them.
    new.owner_id := auth.uid();
    new.household_id := public.current_household();
    if new.household_id is null then raise exception 'join or create a household first'; end if;
    return new;
  end if;
  -- UPDATE: immutable ownership; only the owner may change visibility.
  new.owner_id := old.owner_id;
  new.household_id := old.household_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  if new.visibility <> old.visibility and auth.uid() <> old.owner_id then
    raise exception 'only the owner can change visibility';
  end if;
  return new;
end $$;

-- Reusable: attach guard trigger, indexes and the standard RLS policies to a table that has the
-- common columns (id, household_id, owner_id, visibility, created_at, updated_at).
-- Not callable from the API: execute is revoked from every client role.
create or replace function public.apply_standard_rls(t text) returns void
language plpgsql as $f$
begin
  execute format('alter table public.%I enable row level security', t);
  execute format('create index on public.%I (household_id, owner_id)', t);
  execute format('create index on public.%I (owner_id)', t);
  execute format('create trigger guard_%1$s before insert or update on public.%1$I for each row execute function public.guard_row()', t);

  execute format($p$create policy %1$s_select on public.%1$I for select to authenticated
    using (owner_id = auth.uid() or (visibility = 'shared' and household_id = public.current_household()))$p$, t);
  execute format($p$create policy %1$s_insert on public.%1$I for insert to authenticated
    with check (owner_id = auth.uid() and household_id = public.current_household())$p$, t);
  execute format($p$create policy %1$s_update on public.%1$I for update to authenticated
    using (owner_id = auth.uid() or (visibility = 'shared' and household_id = public.current_household()))
    with check (owner_id = auth.uid() or (visibility = 'shared' and household_id = public.current_household()))$p$, t);
  execute format($p$create policy %1$s_delete on public.%1$I for delete to authenticated
    using (owner_id = auth.uid())$p$, t);

  execute format('revoke all on public.%I from anon', t);
end $f$;
revoke all on function public.apply_standard_rls(text) from public, anon, authenticated;

select public.apply_standard_rls(t)
from unnest(array['goals','transactions','health_logs','habits','tasks','trips','journal_entries']) as t;
