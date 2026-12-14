-- Month-wise finance tracking: loans (EMI schedules), credit cards (billing cycles), savings goals (contributions).
--
-- Principles
--   * Nothing derived is stored: loan schedules / interest-principal split, card statements and balances, goal balances
--     and monthly summaries are all computed from these raw records, so editing or deleting an entry recalculates history.
--   * Parent tables (loans, credit_cards, savings_goals) use the standard owner / private-or-shared model.
--   * Child tables (loan_payments, card_transactions, card_payments, savings_entries) have NO visibility of their own:
--     you can see / add / edit them exactly when you can see the parent. A partner's entry on a shared loan is visible to the
--     owner; entries on a private loan are never visible to the partner.
--   * Existing `liabilities` and `accounts` tables are untouched (they become "Other debts" / "Cash & savings").

-- ───────────── loans ─────────────
create table public.loans (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 200),
  lender text not null default '',
  original_amount numeric(16,2) not null check (original_amount > 0),
  disbursement_date date,
  interest_rate numeric(6,3) not null default 0 check (interest_rate between 0 and 100),   -- annual %, reducing balance
  tenure_months int not null check (tenure_months between 1 and 600),
  emi_amount numeric(16,2) not null check (emi_amount >= 0),
  emi_start_date date not null,                                                           -- first EMI due date
  emi_due_day int not null check (emi_due_day between 1 and 31),                          -- day of month for later EMIs
  outstanding_principal numeric(16,2) not null check (outstanding_principal >= 0),         -- principal owed on balance_as_of
  balance_as_of date not null,
  status text not null default 'active' check (status in ('active','closed'))
);

create table public.loan_payments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,  -- who recorded it
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  loan_id uuid not null references public.loans(id) on delete cascade,
  kind text not null check (kind in ('emi','prepayment')),
  paid_on date not null,
  amount numeric(16,2) not null check (amount > 0),
  for_due_date date,                                                                       -- which EMI this pays
  note text not null default '',
  constraint loan_payment_kind_due check ((kind = 'emi' and for_due_date is not null) or (kind = 'prepayment' and for_due_date is null))
);

-- ───────────── credit cards ─────────────
create table public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 200),
  bank text not null default '',
  credit_limit numeric(16,2) not null default 0 check (credit_limit >= 0),
  statement_day int not null default 1 check (statement_day between 1 and 28),
  payment_due_day int not null default 5 check (payment_due_day between 1 and 31),       -- day of month the bill is due (first such day after the statement date)
  opening_balance numeric(16,2) not null default 0 check (opening_balance >= 0),          -- already-billed dues when you started tracking
  opening_as_of date not null default current_date,
  status text not null default 'active' check (status in ('active','closed'))
);

create table public.card_transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  card_id uuid not null references public.credit_cards(id) on delete cascade,
  txn_date date not null,
  kind text not null default 'purchase' check (kind in ('purchase','refund')),
  amount numeric(16,2) not null check (amount > 0),
  category text not null default 'Shopping',
  description text not null default '',
  statement_month date not null check (extract(day from statement_month) = 1)             -- billing cycle (first of month of the statement)
);

create table public.card_payments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  card_id uuid not null references public.credit_cards(id) on delete cascade,
  paid_on date not null,
  amount numeric(16,2) not null check (amount > 0),
  statement_month date check (statement_month is null or extract(day from statement_month) = 1), -- null = the opening (previous) balance
  note text not null default ''
);

-- ───────────── savings goals ─────────────
create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 200),
  account_id uuid references public.accounts(id) on delete set null,   -- if set: money is held inside this account (already counted there)
  destination text not null default '',
  target_amount numeric(16,2) not null default 0 check (target_amount >= 0),
  initial_balance numeric(16,2) not null default 0 check (initial_balance >= 0),
  target_date date,
  monthly_target numeric(16,2) check (monthly_target is null or monthly_target >= 0),
  is_emergency_fund boolean not null default false
);

create table public.savings_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  goal_id uuid not null references public.savings_goals(id) on delete cascade,
  kind text not null check (kind in ('contribution','withdrawal','interest')),
  entry_date date not null,
  amount numeric(16,2) not null check (amount > 0),
  other_account_id uuid references public.accounts(id) on delete set null,  -- source (contribution) / destination (withdrawal): a transfer, never income/expense
  note text not null default ''
);

-- ───────────── standard model for the parents ─────────────
select public.apply_standard_rls(t) from unnest(array['loans','credit_cards','savings_goals']) as t;

-- ───────────── child tables: access follows the parent ─────────────
create or replace function public.guard_child() returns trigger
language plpgsql security definer set search_path = public as $$
-- TG_ARGV[0] = name of the parent foreign-key column (immutable after insert)
begin
  if tg_op = 'INSERT' then
    new.owner_id := auth.uid();
    new.household_id := public.current_household();
    if new.household_id is null then raise exception 'join or create a household first'; end if;
    return new;
  end if;
  new.owner_id := old.owner_id;
  new.household_id := old.household_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  new := jsonb_populate_record(new, jsonb_build_object(tg_argv[0], to_jsonb(old) -> tg_argv[0]));
  return new;
end $$;

create or replace function public.apply_child_rls(child text, parent text, fk text) returns void
language plpgsql as $f$
declare visible text := format('exists (select 1 from public.%I p where p.id = %I)', parent, fk);
begin
  execute format('alter table public.%I enable row level security', child);
  execute format('create index on public.%I (%I)', child, fk);
  execute format('create index on public.%I (owner_id)', child);
  execute format('create index on public.%I (household_id, owner_id)', child);
  execute format('create trigger guard_%1$s before insert or update on public.%1$I for each row execute function public.guard_child(%2$L)', child, fk);
  -- the sub-select is evaluated with the caller's own RLS, so "parent visible" == the parent's select policy
  execute format('create policy %1$s_select on public.%1$I for select to authenticated using (%2$s)', child, visible);
  execute format('create policy %1$s_insert on public.%1$I for insert to authenticated with check (owner_id = auth.uid() and household_id = public.current_household() and %2$s)', child, visible);
  execute format('create policy %1$s_update on public.%1$I for update to authenticated using (%2$s) with check (%2$s)', child, visible);
  -- delete: whoever recorded it, or the owner of the parent
  execute format($p$create policy %1$s_delete on public.%1$I for delete to authenticated
    using (owner_id = auth.uid() or exists (select 1 from public.%2$I p where p.id = %3$I and p.owner_id = auth.uid()))$p$, child, parent, fk);
  execute format('revoke all on public.%I from anon', child);
end $f$;
revoke all on function public.apply_child_rls(text, text, text), public.guard_child() from public, anon, authenticated;

select public.apply_child_rls('loan_payments', 'loans', 'loan_id');
select public.apply_child_rls('card_transactions', 'credit_cards', 'card_id');
select public.apply_child_rls('card_payments', 'credit_cards', 'card_id');
select public.apply_child_rls('savings_entries', 'savings_goals', 'goal_id');

-- A savings entry may only point at an account the writer can see (transfer source / destination).
drop policy savings_entries_insert on public.savings_entries;
create policy savings_entries_insert on public.savings_entries for insert to authenticated
  with check (
    owner_id = auth.uid() and household_id = public.current_household()
    and exists (select 1 from public.savings_goals p where p.id = goal_id)
    and (other_account_id is null or exists (select 1 from public.accounts a where a.id = other_account_id))
  );
drop policy savings_entries_update on public.savings_entries;
create policy savings_entries_update on public.savings_entries for update to authenticated
  using (exists (select 1 from public.savings_goals p where p.id = goal_id))
  with check (
    exists (select 1 from public.savings_goals p where p.id = goal_id)
    and (other_account_id is null or exists (select 1 from public.accounts a where a.id = other_account_id))
  );

-- Reports are keyed by date.
create index on public.loan_payments (loan_id, paid_on);
create index on public.card_transactions (card_id, statement_month);
create index on public.card_transactions (card_id, txn_date);
create index on public.card_payments (card_id, paid_on);
create index on public.savings_entries (goal_id, entry_date);

-- ───────────── privileges (see 0005: new tables are not auto-granted) ─────────────
grant select, insert, update, delete on
  public.loans, public.loan_payments, public.credit_cards, public.card_transactions, public.card_payments,
  public.savings_goals, public.savings_entries
to authenticated;
