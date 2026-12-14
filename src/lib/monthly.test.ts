import { describe, expect, it } from 'vitest'
import type { RecordRow } from '../data/types'
import { compareRows, monthlySummary, yearSeries, yearTotals } from './monthly'
import { computeWealth, EMPTY_FINANCE, type FinanceData } from './wealth'

const r = (o: Record<string, unknown>) => o as unknown as RecordRow
const today = '2026-12-20'
const tx = [
  r({ id: 't1', kind: 'income', amount: 100000, occurred_on: '2026-12-01', category: 'Salary' }),
  r({ id: 't2', kind: 'income', amount: 5000, occurred_on: '2026-12-10', category: 'Additional income' }),
  r({ id: 't3', kind: 'expense', amount: 30000, occurred_on: '2026-12-02', category: 'Rent' }),
  r({ id: 't4', kind: 'expense', amount: 8000, occurred_on: '2026-12-05', category: 'Groceries' }),
  r({ id: 't5', kind: 'expense', amount: 10000, occurred_on: '2026-12-06', category: 'Investment: SIP / mutual fund' }),
  r({ id: 't6', kind: 'expense', amount: 99999, occurred_on: '2026-12-07', category: 'Loan EMI' }),            // legacy: excluded everywhere
  r({ id: 't7', kind: 'expense', amount: 2000, occurred_on: '2026-11-05', category: 'Groceries' }),
]
const loan = r({ id: 'L1', name: 'Car loan', original_amount: 100000, interest_rate: 12, tenure_months: 12, emi_amount: 8884.88, emi_start_date: '2026-02-05', emi_due_day: 5, outstanding_principal: 100000, balance_as_of: '2026-01-10', status: 'active' })
// every EMI from February to December was paid on its due date
const loanPays = Array.from({ length: 11 }, (_, i) => {
  const due = `2026-${String(i + 2).padStart(2, '0')}-05`
  return r({ id: `p${i}`, loan_id: 'L1', kind: 'emi', paid_on: due, amount: 8884.88, for_due_date: due })
})
const card = r({ id: 'C1', name: 'HDFC card', credit_limit: 200000, statement_day: 15, payment_due_day: 5, opening_balance: 0, opening_as_of: '2026-10-01' })
const cardTxns = [
  r({ id: 'x1', card_id: 'C1', kind: 'purchase', amount: 20000, txn_date: '2026-11-20', category: 'Shopping', description: '', statement_month: '2026-12-01' }),
  r({ id: 'x2', card_id: 'C1', kind: 'purchase', amount: 3000, txn_date: '2026-12-02', category: 'Food', description: '', statement_month: '2026-12-01' }),
  r({ id: 'x3', card_id: 'C1', kind: 'refund', amount: 500, txn_date: '2026-12-03', category: 'Shopping', description: '', statement_month: '2026-12-01' }),
  r({ id: 'x4', card_id: 'C1', kind: 'purchase', amount: 1000, txn_date: '2026-12-18', category: 'Fuel', description: '', statement_month: '2027-01-01' }),
]
const cardPays = [r({ id: 'cp1', card_id: 'C1', paid_on: '2026-12-18', amount: 12000, statement_month: '2026-12-01' })]
const goal = r({ id: 'G1', name: 'Emergency Fund', account_id: null, target_amount: 700000, initial_balance: 200000, target_date: null, monthly_target: 15000, is_emergency_fund: true })
const goalEntries = [
  r({ id: 'e1', goal_id: 'G1', kind: 'contribution', entry_date: '2026-12-10', amount: 10000, other_account_id: null, note: '' }),
  r({ id: 'e2', goal_id: 'G1', kind: 'contribution', entry_date: '2026-11-10', amount: 20000, other_account_id: null, note: '' }),
]
const fin: FinanceData = { loans: [loan], loanPayments: loanPays, cards: [card], cardTxns, cardPays, goals: [goal], goalEntries }
const input = { transactions: tx, accounts: [r({ id: 'a1', kind: 'savings', balance: 50000 })], liabilities: [r({ outstanding: 7000 })], fin }

describe('month key format', () => {
  it('a first-of-month date gives the same result as YYYY-MM (the UI passes either)', () => {
    expect(monthlySummary(input, '2026-12-01', today)).toEqual(monthlySummary(input, '2026-12', today))
  })
})

describe('monthly summary (December)', () => {
  const m = monthlySummary(input, '2026-12', today)
  it('income comes from income transactions only', () => {
    expect(m.income.total).toBe(105000)
    expect(m.income.items.map((i) => i.name)).toEqual(['Salary', 'Additional income'])
  })
  it('spending = bank expenses + card purchases net of refunds; no payments, transfers or investments inside it', () => {
    expect(m.expenses.bank).toBe(38000)                         // rent + groceries only
    expect(m.expenses.card).toBe(3000 + 1000 - 500)             // Dec card purchases net of the refund (Nov purchase belongs to November)
    expect(m.expenses.total).toBe(38000 + 3500)
    expect(m.expenses.items.find((i) => i.name === 'Shopping')?.value).toBe(-500)
  })
  it('credit card: bills generated, payments made and outstanding at month end are separate figures', () => {
    expect(m.cards.billed).toBe(22500)                          // statement generated Dec 15: 20000 + 3000 - 500
    expect(m.cards.paid).toBe(12000)
    expect(m.cards.outstandingEnd).toBe(20000 + 3000 - 500 + 1000 - 12000)
  })
  it('loan repayments are split into interest and principal; remaining principal is as of month end', () => {
    expect(m.loans.emiPaid).toBe(8884.88)
    expect(m.loans.interest + m.loans.principal).toBeCloseTo(8884.88, 2)
    expect(m.loans.interest).toBeGreaterThan(0)
    expect(m.loans.principalEnd).toBeLessThan(15000)          // 11 of 12 EMIs paid
    expect(m.loans.principalEnd).toBeGreaterThan(8000)
  })
  it('savings and investments are shown separately and are not expenses', () => {
    expect(m.savings.contributions).toBe(10000)
    expect(m.savings.items).toEqual([{ name: 'Emergency Fund', value: 10000 }])
    expect(m.investments.total).toBe(10000)
    expect(m.expenses.items.some((i) => /Investment|Loan EMI/.test(i.name))).toBe(false)
  })
  it('cash left over (cash basis): card purchases only reduce cash when the bill is paid', () => {
    // 105000 - 38000 bank - 12000 card payment - 8884.88 EMI - 10000 savings - 10000 SIP
    expect(m.totals.cashLeftOver).toBeCloseTo(105000 - 38000 - 12000 - 8884.88 - 10000 - 10000, 2)
  })
  it('liabilities at month end combine loans, cards and (current month only) other debts; available cash is current-month only', () => {
    expect(m.otherDebt).toBe(7000)
    expect(m.totals.liabilitiesEnd).toBeCloseTo(m.loans.owedEnd + m.cards.outstandingEnd + 7000, 2)
    expect(m.totals.availableCash).toBe(50000)
    const nov = monthlySummary(input, '2026-11', today)
    expect(nov.otherDebt).toBeNull(); expect(nov.totals.availableCash).toBeNull()
  })
})

describe('history is never overwritten', () => {
  it('November still shows November numbers after December activity', () => {
    const nov = monthlySummary(input, '2026-11', today)
    expect(nov.expenses.bank).toBe(2000)
    expect(nov.expenses.card).toBe(20000)           // the November purchase by transaction date
    expect(nov.cards.paid).toBe(0)
    expect(nov.cards.outstandingEnd).toBe(20000)    // before December's payment
    expect(nov.savings.contributions).toBe(20000)
  })
  it('year totals add up the months; compare shows month-on-month change', () => {
    const series = yearSeries(input, 2026, today)
    const y = yearTotals(series)
    expect(y.income).toBe(105000)
    expect(y.savings).toBe(30000); expect(y.investments).toBe(10000); expect(y.saveAndInvest).toBe(40000)
    const rows = compareRows(series[11], series[10])
    expect(rows.find((x) => x.label === 'Savings (net)')).toMatchObject({ current: 10000, previous: 20000, delta: -10000 })
  })
})

describe('net worth with the trackers', () => {
  const w = computeWealth(input.accounts, [], input.liabilities, tx, new Date(2026, 11, 20), fin)
  it('liabilities = tracked loan + card balance + other debts (each counted once)', () => {
    expect(w.loanDebt).toBeGreaterThan(0)
    expect(w.cardDebt).toBe(20000 + 3000 - 500 + 1000 - 12000)
    expect(w.totalLiabilities).toBeCloseTo(w.loanDebt + w.cardDebt + 7000, 2)
  })
  it('a standalone savings goal is an asset, counted once', () => {
    expect(w.cash).toBe(50000 + 230000)
    expect(w.savingsAllocation.reduce((s, x) => s + x.value, 0)).toBeCloseTo(w.cash, 2)
    expect(w.emergencyFund).toBe(230000)
  })
  it('paying a card bill leaves net worth unchanged apart from the cash it uses (no second expense)', () => {
    const before = computeWealth(input.accounts, [], [], [], new Date(2026, 11, 20), { ...fin, cardPays: [] })
    const after = computeWealth(input.accounts.map((a) => ({ ...a, balance: 50000 - 12000 }) as RecordRow), [], [], [], new Date(2026, 11, 20), fin)
    expect(after.netWorth).toBeCloseTo(before.netWorth, 2)   // cash -12000, card debt -12000
  })
  it('spending/EMI/savings-rate figures include card purchases and EMIs but exclude bill payments', () => {
    expect(w.avgMonthlyExpense).toBeGreaterThan(0)
    const noPay = computeWealth(input.accounts, [], [], tx, new Date(2026, 11, 20), { ...fin, cardPays: [] })
    expect(noPay.avgMonthlyExpense).toBe(w.avgMonthlyExpense)
  })
  it('empty finance data still works', () => {
    expect(computeWealth([], [], [], [], new Date(), EMPTY_FINANCE).netWorth).toBe(0)
  })
})
