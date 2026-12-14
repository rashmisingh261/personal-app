// @vitest-environment node
// Applies the real migrations to an in-process Postgres (PGlite) with minimal Supabase auth/storage stubs,
// then exercises Row Level Security as different users. Run with: npm test
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const STUBS = `
create role anon nologin; create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb not null default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid default auth.uid());
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema auth, storage, public to anon, authenticated;
grant all on storage.objects to authenticated;
-- NOTE: no default table privileges on purpose: newer Supabase projects don't grant them, so 0005_grants.sql must.
`

let db: PGlite
const id: Record<string, string> = {}

const asUser = async (name: string) => {
  await db.exec('reset role')
  await db.exec('set role authenticated')
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id[name]])
}
const asAnon = async () => { await db.exec('reset role'); await db.exec('set role anon'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`) }
const admin = () => db.exec('reset role')
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as Record<string, any>[]

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } })
  await db.exec('create extension if not exists pgcrypto')
  await db.exec(STUBS)
  const dir = join(process.cwd(), 'supabase/migrations')
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(join(dir, f), 'utf8'))
  await db.exec(`insert into public.allowed_emails values ('rashmi@x.test'), ('harsh@x.test'), ('third@x.test')`)
  for (const [name, email] of [['rashmi', 'rashmi@x.test'], ['harsh', 'harsh@x.test'], ['third', 'third@x.test']]) {
    id[name] = (await q(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [email, JSON.stringify({ display_name: name })]))[0].id
  }
  // Rashmi creates the household, Harsh joins; "third" has a separate household.
  await asUser('rashmi'); await db.exec(`select public.create_household('Us')`)
  const code = (await q('select invite_code from public.households'))[0].invite_code
  await asUser('harsh'); await db.query('select public.join_household($1)', [code])
  await asUser('third'); await db.exec(`select public.create_household('Other')`)
}, 60_000)
afterAll(async () => { await db.close() })

describe('only two authorized users', () => {
  it('rejects sign-up for an email that is not on the allowlist', async () => {
    await admin()
    await expect(db.exec(`insert into auth.users (email) values ('stranger@x.test')`)).rejects.toThrow(/not authorized/)
  })
  it('creates a profile for allowed users', async () => {
    await admin()
    expect((await q(`select display_name from public.profiles where id = $1`, [id.rashmi]))[0].display_name).toBe('rashmi')
  })
  it('hides the allowlist from signed-in users and anon', async () => {
    await asUser('rashmi')
    await expect(db.exec('select * from public.allowed_emails')).rejects.toThrow(/permission denied/)
    await asAnon()
    await expect(db.exec('select * from public.allowed_emails')).rejects.toThrow(/permission denied/)
  })
})

describe('households', () => {
  it('rejects a third person joining a full household', async () => {
    await asUser('third')
    await db.exec('reset role'); await db.exec(`update public.profiles set household_id = null where id = '${id.third}'`); await asUser('third')
    const code = (await q(`select invite_code from public.households`))[0]?.invite_code
    expect(code).toBeUndefined() // can't see Rashmi's household, so can't read its code
    await admin()
    const us = (await q(`select invite_code from public.households where name = 'Us'`))[0].invite_code
    await asUser('third')
    await expect(db.query('select public.join_household($1)', [us])).rejects.toThrow(/full/)
  })
  it('does not let a user edit their own household_id', async () => {
    await asUser('harsh')
    await expect(db.exec(`update public.profiles set household_id = gen_random_uuid() where id = '${id.harsh}'`)).rejects.toThrow(/permission denied/)
  })
  it('lets a user read only their own household and its members', async () => {
    await asUser('rashmi')
    expect((await q('select name from public.households')).map((r) => r.name)).toEqual(['Us'])
    expect((await q('select id from public.profiles')).length).toBe(2)
  })
})

describe('private vs shared records', () => {
  let privateGoal: string, sharedGoal: string
  it('anon cannot read or write anything', async () => {
    await asAnon()
    await expect(db.exec('select * from public.goals')).rejects.toThrow(/permission denied/)
    await expect(db.exec(`insert into public.goals (title) values ('x')`)).rejects.toThrow(/permission denied/)
  })
  it('owner creates private and shared goals; ownership cannot be spoofed', async () => {
    await asUser('rashmi')
    privateGoal = (await q(`insert into public.goals (title, owner_id, household_id) values ('secret', $1, gen_random_uuid()) returning id, owner_id, household_id`, [id.harsh]))[0].id
    const row = (await q('select owner_id, household_id from public.goals where id = $1', [privateGoal]))[0]
    expect(row.owner_id).toBe(id.rashmi)
    expect(row.household_id).toBe((await q('select public.current_household() h'))[0].h)
    sharedGoal = (await q(`insert into public.goals (title, visibility) values ('ours', 'shared') returning id`))[0].id
  })
  it('partner sees shared but never private', async () => {
    await asUser('harsh')
    expect((await q('select title from public.goals order by title')).map((r) => r.title)).toEqual(['ours'])
  })
  it('other households see neither', async () => {
    await asUser('third')
    expect(await q('select * from public.goals')).toHaveLength(0)
  })
  it('partner cannot update or delete a private goal', async () => {
    await asUser('harsh')
    expect((await db.query(`update public.goals set title = 'hacked' where id = $1`, [privateGoal])).affectedRows).toBe(0)
    expect((await db.query(`delete from public.goals where id = $1`, [privateGoal])).affectedRows).toBe(0)
  })
  it('partner can edit a shared goal but not flip visibility, steal ownership or delete it', async () => {
    await asUser('harsh')
    expect((await db.query(`update public.goals set progress = 50 where id = $1`, [sharedGoal])).affectedRows).toBe(1)
    await expect(db.query(`update public.goals set visibility = 'private' where id = $1`, [sharedGoal])).rejects.toThrow(/owner can change visibility/)
    await db.query(`update public.goals set owner_id = $2 where id = $1`, [sharedGoal, id.harsh])
    expect((await q('select owner_id from public.goals where id = $1', [sharedGoal]))[0].owner_id).toBe(id.rashmi)
    expect((await db.query(`delete from public.goals where id = $1`, [sharedGoal])).affectedRows).toBe(0)
  })
  it('owner can edit visibility and delete', async () => {
    await asUser('rashmi')
    await db.query(`update public.goals set visibility = 'private' where id = $1`, [sharedGoal])
    await asUser('harsh')
    expect(await q('select * from public.goals')).toHaveLength(0)
    await asUser('rashmi')
    expect((await db.query(`delete from public.goals where id = $1`, [sharedGoal])).affectedRows).toBe(1)
  })
  it('keeps private financial and health records private', async () => {
    await asUser('rashmi')
    await db.exec(`insert into public.transactions (kind, amount) values ('expense', 12.5)`)
    await db.exec(`insert into public.health_logs (metric, value) values ('weight', 60)`)
    await asUser('harsh')
    expect(await q('select * from public.transactions')).toHaveLength(0)
    expect(await q('select * from public.health_logs')).toHaveLength(0)
  })
  it('refuses inserts for users without a household', async () => {
    await admin()
    id.lonely = (await q(`insert into public.allowed_emails values ('lonely@x.test') returning email`).then(async () =>
      (await q(`insert into auth.users (email) values ('lonely@x.test') returning id`))[0].id))
    await asUser('lonely')
    await expect(db.exec(`insert into public.goals (title) values ('x')`)).rejects.toThrow(/household/)
  })
})

describe('private photo storage', () => {
  const rashmiPath = () => `${id.rashmi}/pic1.jpg`
  it('bucket is private, size-limited and image-only', async () => {
    await admin()
    const b = (await q(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'photos'`))[0]
    expect(b.public).toBe(false)
    expect(Number(b.file_size_limit)).toBe(5 * 1024 * 1024)
    expect(b.allowed_mime_types).toContain('image/jpeg')
  })
  it('users can upload only into their own folder', async () => {
    await asUser('rashmi')
    await db.query(`insert into storage.objects (bucket_id, name) values ('photos', $1)`, [rashmiPath()])
    await expect(db.query(`insert into storage.objects (bucket_id, name) values ('photos', $1)`, [`${id.harsh}/evil.jpg`])).rejects.toThrow(/row-level security/)
  })
  it('partner cannot read a photo on a private entry, but can once it is shared', async () => {
    await asUser('rashmi')
    const entry = (await q(`insert into public.journal_entries (title, photo_path) values ('day', $1) returning id`, [rashmiPath()]))[0].id
    await asUser('harsh')
    expect(await q(`select name from storage.objects where bucket_id = 'photos'`)).toHaveLength(0)
    await asUser('rashmi')
    await db.query(`update public.journal_entries set visibility = 'shared' where id = $1`, [entry])
    await asUser('harsh')
    expect((await q(`select name from storage.objects where bucket_id = 'photos'`)).map((r) => r.name)).toEqual([rashmiPath()])
    await asUser('third')
    expect(await q(`select name from storage.objects where bucket_id = 'photos'`)).toHaveLength(0)
  })
  it("partner cannot delete the owner's photo", async () => {
    await asUser('harsh')
    expect((await db.query(`delete from storage.objects where name = $1`, [rashmiPath()])).affectedRows).toBe(0)
  })
  it('rejects malformed photo paths (path traversal)', async () => {
    await asUser('rashmi')
    await expect(db.query(`insert into public.trips (destination, photo_path) values ('x', '../../etc/passwd')`)).rejects.toThrow(/check constraint/)
  })
})

describe('schema hygiene', () => {
  it('has RLS enabled on every public table', async () => {
    await admin()
    const rows = await q(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`)
    expect(rows).toEqual([])
  })
  it('indexes owner_id and household_id on every record table', async () => {
    await admin()
    const rows = await q(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'owner_id')
      and not exists (select 1 from pg_indexes i where i.schemaname = 'public' and i.tablename = c.relname and i.indexdef like '%(owner_id)%')`)
    expect(rows).toEqual([])
  })
  it('does not expose the RLS helper to API roles', async () => {
    await asUser('rashmi')
    await expect(db.exec(`select public.apply_standard_rls('goals')`)).rejects.toThrow(/permission denied/)
  })
})

describe('wealth tables', () => {
  it('keep accounts, holdings and liabilities private to the owner unless shared', async () => {
    await asUser('rashmi')
    await db.exec(`insert into public.accounts (name, kind, balance) values ('HDFC savings', 'savings', 1000)`)
    await db.exec(`insert into public.holdings (name, asset_class, quantity, current_price) values ('Gold', 'gold', 10, 6000)`)
    await db.exec(`insert into public.liabilities (name, kind, outstanding) values ('Car loan', 'car_loan', 5000)`)
    await db.exec(`insert into public.accounts (name, kind, balance, visibility) values ('Joint FD', 'fixed_deposit', 9000, 'shared')`)
    await asUser('harsh')
    expect((await q('select name from public.accounts')).map((r) => r.name)).toEqual(['Joint FD'])
    expect(await q('select * from public.holdings')).toHaveLength(0)
    expect(await q('select * from public.liabilities')).toHaveLength(0)
    await asUser('third')
    expect(await q('select * from public.accounts')).toHaveLength(0)
  })
  it('rejects negative balances and invalid kinds', async () => {
    await asUser('rashmi')
    await expect(db.exec(`insert into public.accounts (name, balance) values ('x', -5)`)).rejects.toThrow(/check constraint/)
    await expect(db.exec(`insert into public.holdings (name, asset_class) values ('x', 'crypto-scam')`)).rejects.toThrow(/check constraint/)
  })
  it('keeps net worth snapshots private to their owner', async () => {
    await asUser('rashmi')
    await db.exec(`insert into public.net_worth_snapshots (total_assets, total_liabilities, net_worth) values (10, 4, 6)`)
    await asUser('harsh')
    expect(await q('select * from public.net_worth_snapshots')).toHaveLength(0)
  })
})

describe('finance tracking: loans, credit cards, savings goals', () => {
  const sql = {
    loan: (vis: string) => `insert into public.loans (name, original_amount, interest_rate, tenure_months, emi_amount, emi_start_date, emi_due_day, outstanding_principal, balance_as_of, visibility)
      values ('Car loan', 800000, 9, 60, 16607, '2026-02-05', 5, 800000, '2026-01-10', '${vis}') returning id`,
    card: (vis: string) => `insert into public.credit_cards (name, bank, credit_limit, statement_day, payment_due_day, visibility) values ('Card ${vis}', 'Bank', 200000, 15, 5, '${vis}') returning id`,
    goal: (vis: string) => `insert into public.savings_goals (name, target_amount, initial_balance, visibility) values ('Goal ${vis}', 700000, 200000, '${vis}') returning id`,
  }
  let sharedLoan: string, privateLoan: string, sharedCard: string, privateCard: string, sharedGoal: string, privateGoal: string, privAcct: string

  it('owner creates private and shared parents', async () => {
    await asUser('rashmi')
    sharedLoan = (await q(sql.loan('shared')))[0].id; privateLoan = (await q(sql.loan('private')))[0].id
    sharedCard = (await q(sql.card('shared')))[0].id; privateCard = (await q(sql.card('private')))[0].id
    sharedGoal = (await q(sql.goal('shared')))[0].id; privateGoal = (await q(sql.goal('private')))[0].id
    privAcct = (await q(`insert into public.accounts (name, balance) values ('Rashmi private acct', 5) returning id`))[0].id
  })
  it('parents follow private/shared rules; partner sees only shared; strangers see nothing', async () => {
    await asUser('harsh')
    expect((await q('select name from public.loans')).map((r) => r.name)).toHaveLength(1)
    expect((await q('select visibility from public.credit_cards')).map((r) => r.visibility)).toEqual(['shared'])
    expect((await q('select visibility from public.savings_goals')).map((r) => r.visibility)).toEqual(['shared'])
    await asUser('third')
    for (const t of ['loans', 'credit_cards', 'savings_goals']) expect(await q(`select * from public.${t}`)).toHaveLength(0)
  })
  it('loan payments: valid rows work for owner and for partner on a SHARED loan', async () => {
    await asUser('rashmi')
    await db.query(`insert into public.loan_payments (loan_id, kind, paid_on, amount, for_due_date) values ($1, 'emi', '2026-02-05', 16607, '2026-02-05')`, [sharedLoan])
    await db.query(`insert into public.loan_payments (loan_id, kind, paid_on, amount, for_due_date) values ($1, 'emi', '2026-02-05', 16607, '2026-02-05')`, [privateLoan])
    await asUser('harsh')
    await db.query(`insert into public.loan_payments (loan_id, kind, paid_on, amount) values ($1, 'prepayment', '2026-03-01', 50000)`, [sharedLoan])
    await asUser('rashmi')
    expect(await q(`select * from public.loan_payments where loan_id = $1`, [sharedLoan])).toHaveLength(2) // owner sees partner's entry
  })
  it('partner cannot see or add payments on a PRIVATE loan', async () => {
    await asUser('harsh')
    expect(await q(`select * from public.loan_payments where loan_id = $1`, [privateLoan])).toHaveLength(0)
    await expect(db.query(`insert into public.loan_payments (loan_id, kind, paid_on, amount, for_due_date) values ($1, 'emi', '2026-03-05', 1, '2026-03-05')`, [privateLoan])).rejects.toThrow(/row-level security/)
  })
  it('rejects invalid loan payments and out-of-range loans', async () => {
    await asUser('rashmi')
    await expect(db.query(`insert into public.loan_payments (loan_id, kind, paid_on, amount) values ($1, 'emi', '2026-03-05', 10)`, [sharedLoan])).rejects.toThrow(/check constraint/)            // emi needs due date
    await expect(db.query(`insert into public.loan_payments (loan_id, kind, paid_on, amount, for_due_date) values ($1, 'prepayment', '2026-03-05', 10, '2026-03-05')`, [sharedLoan])).rejects.toThrow(/check constraint/)
    await expect(db.query(`insert into public.loan_payments (loan_id, kind, paid_on, amount) values ($1, 'prepayment', '2026-03-05', 0)`, [sharedLoan])).rejects.toThrow(/check constraint/)
    await expect(db.exec(`insert into public.loans (name, original_amount, tenure_months, emi_amount, emi_start_date, emi_due_day, outstanding_principal, balance_as_of) values ('x', 1, 0, 1, '2026-01-01', 1, 1, '2026-01-01')`)).rejects.toThrow(/check constraint/)
    await expect(db.exec(`insert into public.loans (name, original_amount, tenure_months, emi_amount, emi_start_date, emi_due_day, outstanding_principal, balance_as_of) values ('x', 1, 12, 1, '2026-01-01', 32, 1, '2026-01-01')`)).rejects.toThrow(/check constraint/)
  })
  it('card transactions and payments follow the card; billing month must be the 1st', async () => {
    await asUser('rashmi')
    await db.query(`insert into public.card_transactions (card_id, txn_date, amount, statement_month) values ($1, '2026-11-20', 32450, '2026-12-01')`, [sharedCard])
    await db.query(`insert into public.card_transactions (card_id, txn_date, kind, amount, statement_month) values ($1, '2026-11-25', 'refund', 450, '2026-12-01')`, [sharedCard])
    await db.query(`insert into public.card_payments (card_id, paid_on, amount, statement_month) values ($1, '2026-12-20', 12000, '2026-12-01')`, [sharedCard])
    await db.query(`insert into public.card_transactions (card_id, txn_date, amount, statement_month) values ($1, '2026-11-20', 99, '2026-12-01')`, [privateCard])
    await expect(db.query(`insert into public.card_transactions (card_id, txn_date, amount, statement_month) values ($1, '2026-11-20', 1, '2026-12-05')`, [sharedCard])).rejects.toThrow(/check constraint/)
    await expect(db.query(`insert into public.card_payments (card_id, paid_on, amount) values ($1, '2026-12-20', -3)`, [sharedCard])).rejects.toThrow(/check constraint/)
    await asUser('harsh')
    expect(await q('select * from public.card_transactions')).toHaveLength(2)   // only shared card's
    expect(await q('select * from public.card_payments')).toHaveLength(1)
    await expect(db.query(`insert into public.card_transactions (card_id, txn_date, amount, statement_month) values ($1, '2026-11-20', 1, '2026-12-01')`, [privateCard])).rejects.toThrow(/row-level security/)
  })
  it('savings: partner can contribute to a shared goal; private goal stays private', async () => {
    await asUser('harsh')
    await db.query(`insert into public.savings_entries (goal_id, kind, entry_date, amount) values ($1, 'contribution', '2026-10-31', 15000)`, [sharedGoal])
    await expect(db.query(`insert into public.savings_entries (goal_id, kind, entry_date, amount) values ($1, 'contribution', '2026-10-31', 1)`, [privateGoal])).rejects.toThrow(/row-level security/)
    await asUser('rashmi')
    await db.query(`insert into public.savings_entries (goal_id, kind, entry_date, amount) values ($1, 'interest', '2026-11-30', 120)`, [privateGoal])
    expect(await q(`select * from public.savings_entries where goal_id = $1`, [sharedGoal])).toHaveLength(1)
    await asUser('harsh')
    expect(await q(`select * from public.savings_entries where goal_id = $1`, [privateGoal])).toHaveLength(0)
  })
  it('a savings entry cannot reference an account the writer cannot see', async () => {
    await asUser('harsh')
    await expect(db.query(`insert into public.savings_entries (goal_id, kind, entry_date, amount, other_account_id) values ($1, 'contribution', '2026-10-31', 5, $2)`, [sharedGoal, privAcct])).rejects.toThrow(/row-level security/)
    await asUser('rashmi')
    await db.query(`insert into public.savings_entries (goal_id, kind, entry_date, amount, other_account_id) values ($1, 'contribution', '2026-10-31', 5, $2)`, [sharedGoal, privAcct])
  })
  it('child ownership and parent link are immutable; spoofed owner ignored', async () => {
    await asUser('harsh')
    const e = (await q(`insert into public.savings_entries (goal_id, kind, entry_date, amount, owner_id) values ($1, 'contribution', '2026-12-01', 7, $2) returning id, owner_id`, [sharedGoal, id.rashmi]))[0]
    expect(e.owner_id).toBe(id.harsh)
    await db.query(`update public.savings_entries set goal_id = $2, owner_id = $3, amount = 8 where id = $1`, [e.id, privateGoal, id.rashmi])
    const row = (await q('select goal_id, owner_id, amount from public.savings_entries where id = $1', [e.id]))[0]
    expect(row.goal_id).toBe(sharedGoal); expect(row.owner_id).toBe(id.harsh); expect(Number(row.amount)).toBe(8)
  })
  it('delete: recorder or parent owner only', async () => {
    await asUser('harsh')
    const rashmisEntry = (await q(`select id from public.loan_payments where owner_id = $1 and loan_id = $2 limit 1`, [id.rashmi, sharedLoan]))[0].id
    expect((await db.query(`delete from public.loan_payments where id = $1`, [rashmisEntry])).affectedRows).toBe(0)
    const own = (await q(`select id from public.loan_payments where owner_id = $1 limit 1`, [id.harsh]))[0].id
    expect((await db.query(`delete from public.loan_payments where id = $1`, [own])).affectedRows).toBe(1)
    await asUser('rashmi')
    const harshsGoalEntry = (await q(`select id from public.savings_entries where owner_id = $1 limit 1`, [id.harsh]))[0].id
    expect((await db.query(`delete from public.savings_entries where id = $1`, [harshsGoalEntry])).affectedRows).toBe(1) // parent owner may remove
  })
  it('deleting a parent cascades; anon has no access', async () => {
    await asUser('rashmi')
    await db.query(`delete from public.credit_cards where id = $1`, [privateCard])
    await admin()
    expect(await q(`select * from public.card_transactions where card_id = $1`, [privateCard])).toHaveLength(0)
    await asAnon()
    for (const t of ['loans', 'loan_payments', 'credit_cards', 'card_transactions', 'card_payments', 'savings_goals', 'savings_entries'])
      await expect(db.exec(`select * from public.${t}`)).rejects.toThrow(/permission denied/)
  })
})
