import type { RecordRow } from '../data/types'
import { addDays, addMonths, addMonthsOnDay, EPS, firstOfMonth, round2 } from './dates'

/**
 * Credit-card engine. Each card has billing cycles ("statements"), one per month:
 *   - the statement for month M is generated on `statement_day` of M and covers purchases from the day after the
 *     previous statement date up to and including this one
 *   - it is due on `payment_due_day` of the month, the first such day after generation
 *   - every purchase / refund carries the cycle it belongs to (`statement_month`), defaulted from its date
 *   - a payment is applied to one statement (or to the opening balance), so it reduces only that statement's balance
 * Paying a bill is NOT spending: purchases are the expense, payments only settle what is owed.
 * Opening balance = dues already billed and unpaid when tracking began; add purchases made since as transactions.
 */
export interface Card { credit_limit: number; statement_day: number; payment_due_day: number; opening_balance: number; opening_as_of: string }
export interface CardTxn { id: string; txn_date: string; kind: 'purchase' | 'refund'; amount: number; category: string; description: string; statement_month: string }
export interface CardPay { id: string; paid_on: string; amount: number; statement_month: string | null }
export type StatementStatus = 'unbilled' | 'generated' | 'partial' | 'paid' | 'overdue'

export interface Statement {
  month: string | null            // first-of-month key; null = opening (previous) balance
  label: string
  periodStart: string | null
  statementDate: string | null
  dueDate: string | null
  total: number                   // purchases - refunds
  purchases: number
  refunds: number
  paid: number
  remaining: number
  txnCount: number
  generated: boolean
  status: StatementStatus
}
export interface CardResult {
  statements: Statement[]         // oldest first, includes the open (unbilled) cycle
  openMonth: string
  billedRemaining: number         // generated statements still owed (incl. opening balance)
  unbilled: number
  outstanding: number             // everything owed on the card (raw, may be negative if overpaid / refunded)
  utilized: number
  available: number
  utilizationPct: number
  nextDue: Statement | null
  overdue: Statement[]
}

export const toCard = (r: RecordRow): Card => ({
  credit_limit: Number(r.credit_limit), statement_day: Number(r.statement_day), payment_due_day: Number(r.payment_due_day),
  opening_balance: Number(r.opening_balance), opening_as_of: String(r.opening_as_of),
})
export const toTxn = (r: RecordRow): CardTxn => ({
  id: r.id, txn_date: String(r.txn_date), kind: r.kind as 'purchase' | 'refund', amount: Number(r.amount),
  category: String(r.category ?? ''), description: String(r.description ?? ''), statement_month: String(r.statement_month),
})
export const toPay = (r: RecordRow): CardPay => ({ id: r.id, paid_on: String(r.paid_on), amount: Number(r.amount), statement_month: r.statement_month ? String(r.statement_month) : null })

export const signed = (t: Pick<CardTxn, 'kind' | 'amount'>) => (t.kind === 'refund' ? -t.amount : t.amount)
export const statementDateOf = (month: string, day: number) => `${month.slice(0, 7)}-${String(day).padStart(2, '0')}`
/** Due date = the first date with the card's due day-of-month that falls after the statement date (clamped to short months). */
export function dueDateOfStatement(card: Pick<Card, 'statement_day' | 'payment_due_day'>, month: string): string {
  const stmt = statementDateOf(month, card.statement_day)
  const sameMonth = addMonthsOnDay(firstOfMonth(stmt), 0, card.payment_due_day)
  return sameMonth > stmt ? sameMonth : addMonthsOnDay(firstOfMonth(stmt), 1, card.payment_due_day)
}

/** Cycle a transaction date falls into by default (the statement generated on/after that date). */
export function statementMonthFor(date: string, statementDay: number): string {
  return date.slice(8, 10) <= String(statementDay).padStart(2, '0') ? firstOfMonth(date) : addMonths(date, 1)
}
/** The cycle that is currently collecting (unbilled) transactions. */
export function openCycle(today: string, statementDay: number): string {
  const m = firstOfMonth(today)
  return statementDateOf(m, statementDay) <= today ? addMonths(m, 1) : m
}

export function computeCard(card: Card, txns: CardTxn[], pays: CardPay[], today: string): CardResult {
  const open = openCycle(today, card.statement_day)
  const months = new Set<string>([open])
  for (const t of txns) months.add(t.statement_month)
  for (const p of pays) if (p.statement_month) months.add(p.statement_month)
  const sorted = [...months].sort()
  // fill gaps so every month between the first and the open cycle has a statement
  const first = sorted[0]
  const all: string[] = []
  for (let m = first; m <= sorted[sorted.length - 1]; m = addMonths(m, 1)) all.push(m)

  const statements: Statement[] = []
  if (card.opening_balance > EPS || pays.some((p) => p.statement_month === null)) {
    const paid = round2(pays.filter((p) => p.statement_month === null).reduce((s, p) => s + p.amount, 0))
    const remaining = round2(card.opening_balance - paid)
    statements.push({
      month: null, label: 'Previous balance', periodStart: null, statementDate: card.opening_as_of, dueDate: null,
      total: card.opening_balance, purchases: card.opening_balance, refunds: 0, paid, remaining, txnCount: 0, generated: true,
      status: remaining <= EPS ? 'paid' : paid > EPS ? 'partial' : 'generated',
    })
  }
  for (const month of all) {
    const mine = txns.filter((t) => t.statement_month === month)
    const purchases = round2(mine.filter((t) => t.kind === 'purchase').reduce((s, t) => s + t.amount, 0))
    const refunds = round2(mine.filter((t) => t.kind === 'refund').reduce((s, t) => s + t.amount, 0))
    const total = round2(purchases - refunds)
    const paid = round2(pays.filter((p) => p.statement_month === month).reduce((s, p) => s + p.amount, 0))
    const stmtDate = statementDateOf(month, card.statement_day)
    const generated = stmtDate <= today
    const dueDate = dueDateOfStatement(card, month)
    const remaining = round2(total - paid)
    let status: StatementStatus
    if (!generated) status = 'unbilled'
    else if (remaining <= EPS) status = 'paid'
    else if (dueDate < today) status = 'overdue'
    else if (paid > EPS) status = 'partial'
    else status = 'generated'
    statements.push({
      month, label: month.slice(0, 7), periodStart: addDays(statementDateOf(addMonths(month, -1), card.statement_day), 1),
      statementDate: stmtDate, dueDate, total, purchases, refunds, paid, remaining, txnCount: mine.length, generated, status,
    })
  }

  const billed = statements.filter((s) => s.generated)
  const billedRemaining = round2(billed.reduce((s, x) => s + x.remaining, 0))
  const unbilled = round2(statements.filter((s) => !s.generated).reduce((s, x) => s + x.remaining, 0))
  const outstanding = round2(billedRemaining + unbilled)
  const utilized = Math.max(0, outstanding)
  const unpaid = billed.filter((s) => s.remaining > EPS).sort((a, b) => (a.dueDate ?? a.statementDate ?? '').localeCompare(b.dueDate ?? b.statementDate ?? ''))
  return {
    statements, openMonth: open, billedRemaining, unbilled, outstanding, utilized,
    available: round2(card.credit_limit - utilized),
    utilizationPct: card.credit_limit > 0 ? Math.min(999, (utilized / card.credit_limit) * 100) : 0,
    nextDue: unpaid[0] ?? null,
    overdue: statements.filter((s) => s.status === 'overdue'),
  }
}

/** Amount owed on the card at the end of a day (billed + unbilled); used for month-end liability history. */
export function cardOwedAsOf(card: Card, txns: CardTxn[], pays: CardPay[], asOf: string): number {
  const opening = asOf >= card.opening_as_of ? card.opening_balance : 0
  const t = txns.filter((x) => x.txn_date <= asOf).reduce((s, x) => s + signed(x), 0)
  const p = pays.filter((x) => x.paid_on <= asOf).reduce((s, x) => s + x.amount, 0)
  return Math.max(0, round2(opening + t - p))
}

/** What can still be paid against a given statement (null month = opening balance). */
export const remainingFor = (res: CardResult, month: string | null) => res.statements.find((s) => s.month === month)?.remaining ?? 0

export const CARD_CATEGORIES = ['Shopping', 'Food', 'Groceries', 'Travel', 'Bills', 'Fuel', 'Entertainment', 'Health', 'Subscriptions', 'Other']
export { addMonthsOnDay }
