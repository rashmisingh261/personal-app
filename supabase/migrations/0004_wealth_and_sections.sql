-- Wealth management, career, hobbies, notes. Same ownership / visibility model as the other tables.
--
-- NO DOUBLE COUNTING — every asset is recorded exactly once:
--   accounts     cash-like money (savings, current, fixed deposits, emergency fund)
--   holdings     market-priced assets (stocks, mutual funds, ESOP/RSU, gold, silver, other)
--   liabilities  money owed (loans, credit cards)
--   net worth    = sum(accounts.balance) + sum(holdings value) - sum(liabilities.outstanding)
--   transactions are cash-flow records only; they never change net worth by themselves.
-- Prices are entered by the user (no market data is fabricated or fetched).

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 200),
  kind text not null default 'savings' check (kind in ('savings','current','fixed_deposit','emergency_fund','cash')),
  institution text not null default '',
  balance numeric(16,2) not null default 0 check (balance >= 0),
  interest_rate numeric(6,3) check (interest_rate is null or interest_rate between 0 and 100),
  maturity_date date
);

create table public.holdings (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 200),
  asset_class text not null default 'stock' check (asset_class in ('stock','mutual_fund','equity_comp','gold','silver','other_metal','other')),
  symbol text not null default '',
  quantity numeric(18,6) not null default 0 check (quantity >= 0),          -- owned / vested units (grams for metals)
  unvested_quantity numeric(18,6) not null default 0 check (unvested_quantity >= 0), -- tracked but NOT in net worth
  avg_cost numeric(16,4) not null default 0 check (avg_cost >= 0),          -- per unit, what you paid
  strike_price numeric(16,4) not null default 0 check (strike_price >= 0),  -- ESOP exercise price (0 for RSUs/others)
  current_price numeric(16,4) not null default 0 check (current_price >= 0),-- per unit, entered manually
  price_date date
);

create table public.liabilities (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 200),
  kind text not null default 'personal_loan' check (kind in ('home_loan','car_loan','education_loan','personal_loan','credit_card','other')),
  lender text not null default '',
  outstanding numeric(16,2) not null default 0 check (outstanding >= 0),
  interest_rate numeric(6,3) check (interest_rate is null or interest_rate between 0 and 100),
  monthly_payment numeric(16,2) not null default 0 check (monthly_payment >= 0)
);

-- Net worth history: each row is a point-in-time total computed by the app from the records above.
create table public.net_worth_snapshots (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  snapshot_date date not null default current_date,
  scope text not null default 'mine' check (scope in ('mine','shared','all')),
  total_assets numeric(18,2) not null,
  total_liabilities numeric(18,2) not null,
  net_worth numeric(18,2) not null,
  breakdown jsonb not null default '{}'::jsonb
);

create table public.career_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  title text not null check (char_length(title) between 1 and 200),
  kind text not null default 'skill' check (kind in ('skill','course','certification','role','project','book','milestone')),
  status text not null default 'planned' check (status in ('planned','in_progress','done')),
  progress int not null default 0 check (progress between 0 and 100),
  due_date date,
  notes text not null default ''
);

create table public.hobbies (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 200),
  category text not null default 'Creative',
  status text not null default 'active' check (status in ('exploring','active','paused')),
  hours_logged numeric(8,1) not null default 0 check (hours_logged >= 0),
  notes text not null default ''
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  title text not null check (char_length(title) between 1 and 200),
  category text not null default 'General',
  body text not null default ''
);

select public.apply_standard_rls(t)
from unnest(array['accounts','holdings','liabilities','net_worth_snapshots','career_items','hobbies','notes']) as t;

-- Lookups used by the photo storage policy and snapshot charts.
create index on public.journal_entries (photo_path) where photo_path is not null;
create index on public.trips (photo_path) where photo_path is not null;
create index on public.net_worth_snapshots (owner_id, scope, snapshot_date);
