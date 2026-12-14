import { describe, expect, it } from 'vitest'
import { cardOwedAsOf, computeCard, dueDateOfStatement, openCycle, statementMonthFor, type Card, type CardPay, type CardTxn } from './cards'

const card: Card = { credit_limit: 200000, statement_day: 15, payment_due_day: 5, opening_balance: 0, opening_as_of: '2026-10-01' }
let n = 0
const buy = (txn_date: string, amount: number, statement_month = statementMonthFor(txn_date, 15), category = 'Shopping'): CardTxn =>
  ({ id: String(++n), txn_date, kind: 'purchase', amount, category, description: '', statement_month })
const refund = (txn_date: string, amount: number): CardTxn => ({ ...buy(txn_date, amount), kind: 'refund' })
const pay = (paid_on: string, amount: number, statement_month: string | null): CardPay => ({ id: String(++n), paid_on, amount, statement_month })

describe('billing cycles', () => {
  it('assigns a transaction to the cycle whose statement date is on/after it', () => {
    expect(statementMonthFor('2026-11-15', 15)).toBe('2026-11-01')   // on the statement day -> included
    expect(statementMonthFor('2026-11-16', 15)).toBe('2026-12-01')   // day after -> next statement
    expect(statementMonthFor('2026-12-31', 15)).toBe('2027-01-01')   // year boundary
    expect(statementMonthFor('2026-01-01', 1)).toBe('2026-01-01')
    expect(statementMonthFor('2026-01-02', 1)).toBe('2026-02-01')
  })
  it('due date is the next occurrence of the due day after the statement date', () => {
    expect(dueDateOfStatement({ statement_day: 15, payment_due_day: 5 }, '2026-12-01')).toBe('2027-01-05')   // due day earlier in month -> next month
    expect(dueDateOfStatement({ statement_day: 5, payment_due_day: 25 }, '2026-12-01')).toBe('2026-12-25')   // same month
    expect(dueDateOfStatement({ statement_day: 15, payment_due_day: 31 }, '2027-01-01')).toBe('2027-01-31')
    expect(dueDateOfStatement({ statement_day: 20, payment_due_day: 30 }, '2027-02-01')).toBe('2027-02-28')   // short month clamp
  })
  it('finds the open (unbilled) cycle', () => {
    expect(openCycle('2026-12-10', 15)).toBe('2026-12-01')
    expect(openCycle('2026-12-15', 15)).toBe('2027-01-01')   // generated today, new cycle starts
    expect(openCycle('2026-12-20', 15)).toBe('2027-01-01')
  })
})

describe('statements: the December example', () => {
  const txns = [buy('2026-11-20', 30000), buy('2026-12-01', 3000), refund('2026-12-05', 550)]   // Dec statement total 32,450
  const dec = '2026-12-01'
  it('totals a statement from its purchases minus refunds, and keeps January separate', () => {
    const res = computeCard(card, [...txns, buy('2026-12-20', 5000)], [], '2026-12-31')
    const d = res.statements.find((s) => s.month === dec)!
    expect(d.purchases).toBe(33000); expect(d.refunds).toBe(550); expect(d.total).toBe(32450)
    expect(d.statementDate).toBe('2026-12-15'); expect(d.dueDate).toBe('2027-01-05')
    expect(d.periodStart).toBe('2026-11-16')
    const jan = res.statements.find((s) => s.month === '2027-01-01')!
    expect(jan.total).toBe(5000); expect(jan.status).toBe('unbilled')
  })
  it('partial payment reduces only that statement: 32,450 billed, 12,000 paid, 20,450 remaining', () => {
    const res = computeCard(card, txns, [pay('2026-12-20', 12000, dec)], '2026-12-28')
    const d = res.statements.find((s) => s.month === dec)!
    expect(d.total).toBe(32450); expect(d.paid).toBe(12000); expect(d.remaining).toBe(20450)
    expect(d.status).toBe('partial')
    expect(res.outstanding).toBe(20450)
  })
  it('status flows: unbilled -> generated -> partial -> paid, and overdue past the due date', () => {
    const st = (today: string, pays: CardPay[] = []) => computeCard(card, txns, pays, today).statements.find((s) => s.month === dec)!.status
    expect(st('2026-12-10')).toBe('unbilled')
    expect(st('2026-12-15')).toBe('generated')
    expect(st('2026-12-20', [pay('2026-12-18', 100, dec)])).toBe('partial')
    expect(st('2026-12-20', [pay('2026-12-18', 32450, dec)])).toBe('paid')
    expect(st('2027-01-06')).toBe('overdue')
    expect(st('2027-01-05')).toBe('generated')   // due today is not yet overdue
    expect(st('2027-01-06', [pay('2027-01-03', 10000, dec)])).toBe('overdue')   // partly paid but past due
  })
  it('keeps unbilled spend separate from billed statements', () => {
    const res = computeCard(card, [buy('2026-12-01', 1000), buy('2026-12-20', 400)], [], '2026-12-25')
    expect(res.billedRemaining).toBe(1000); expect(res.unbilled).toBe(400); expect(res.outstanding).toBe(1400)
  })
  it('refunds reduce the statement; a full refund can leave a credit', () => {
    const res = computeCard(card, [buy('2026-12-01', 500), refund('2026-12-02', 800)], [], '2026-12-20')
    expect(res.statements.find((s) => s.month === dec)!.total).toBe(-300)
    expect(res.statements.find((s) => s.month === dec)!.status).toBe('paid')   // nothing to pay
    expect(res.utilized).toBe(0)                                                // credit never counts as utilisation
  })
})

describe('outstanding, limit and independence', () => {
  it('outstanding = opening + purchases - refunds - payments (no double counting)', () => {
    const c: Card = { ...card, opening_balance: 4000 }
    const txns = [buy('2026-11-20', 10000), refund('2026-11-21', 1000), buy('2026-12-20', 2500)]
    const pays = [pay('2026-12-16', 4000, null), pay('2026-12-17', 3000, '2026-11-01')]
    const res = computeCard(c, txns, pays, '2026-12-28')
    expect(res.outstanding).toBe(4000 + 10000 - 1000 + 2500 - 4000 - 3000)
    expect(res.outstanding).toBe(cardOwedAsOf(c, txns, pays, '2026-12-28'))
    expect(res.statements[0].label).toBe('Previous balance'); expect(res.statements[0].status).toBe('paid')
  })
  it('computes utilisation, available credit and the next due statement', () => {
    const early = computeCard(card, [buy('2026-11-20', 50000)], [], '2026-12-01')   // Dec statement not generated yet
    expect(early.utilized).toBe(50000); expect(early.nextDue).toBeNull()
    const res = computeCard(card, [buy('2026-11-20', 50000)], [], '2026-12-20')
    expect(res.utilized).toBe(50000); expect(res.available).toBe(150000); expect(res.utilizationPct).toBe(25)
    expect(res.nextDue?.month).toBe('2026-12-01')
    expect(res.nextDue?.dueDate).toBe('2027-01-05')
  })
  it('cards are independent', () => {
    const a = computeCard(card, [buy('2026-11-20', 100)], [], '2026-12-01')
    const b = computeCard(card, [buy('2026-11-20', 900)], [], '2026-12-01')
    expect(a.outstanding).toBe(100); expect(b.outstanding).toBe(900)
  })
  it('editing a transaction or payment recalculates the statement', () => {
    const t = buy('2026-12-01', 1000), p = pay('2026-12-20', 400, '2026-12-01')
    expect(computeCard(card, [t], [p], '2026-12-25').outstanding).toBe(600)
    expect(computeCard(card, [{ ...t, amount: 1500 }], [p], '2026-12-25').outstanding).toBe(1100)
    expect(computeCard(card, [t], [], '2026-12-25').outstanding).toBe(1000)
  })
  it('month-end history: owed amount changes as purchases and payments happen', () => {
    const txns = [buy('2026-11-20', 1000), buy('2026-12-20', 500)]
    const pays = [pay('2026-12-18', 1000, '2026-11-01')]
    expect(cardOwedAsOf(card, txns, pays, '2026-11-30')).toBe(1000)
    expect(cardOwedAsOf(card, txns, pays, '2026-12-31')).toBe(500)
  })
})
