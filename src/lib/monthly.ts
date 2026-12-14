import type { RecordRow } from '../data/types'
import { num, str } from './analytics'
import { cardOwedAsOf, computeCard, signed, toCard, toPay, toTxn } from './cards'
import { addMonths, monthEnd, round2 } from './dates'
import { simulateLoan, toLoan, toPayment, loanAsOf } from './loans'
import { contributionsInMonth, effectiveAccounts, goalBalanceAsOf, toEntry, toGoal } from './savings'
import { EMPTY_FINANCE, isInvestment, isTransfer, type FinanceData, type Slice } from './wealth'

/**
 * Month-by-month financial picture, derived entirely from the underlying records (nothing is stored per month).
 *
 *  Spending      = bank expenses (excl. transfers/investments) + credit-card purchases net of refunds, by transaction date.
 *                  Card BILL PAYMENTS are not spending (the purchases already are); loan EMIs are shown as loan repayments.
 *  Cash left over (cash basis) = income - bank expenses - card bill payments - loan payments - savings contributions
 *                  (+ withdrawals) - investments. Purchases on a card only reduce cash once the bill is paid.
 *  Liabilities   = loans (principal + unpaid interest) and card balances at month end.
 */
export interface MonthInput { transactions: RecordRow[]; accounts: RecordRow[]; liabilities: RecordRow[]; fin: FinanceData }
export interface MonthSummary {
  month: string
  isCurrent: boolean
  income: { total: number; items: Slice[] }
  expenses: { bank: number; card: number; total: number; items: Slice[] }
  loans: { emiPaid: number; interest: number; principal: number; prepaid: number; total: number; principalEnd: number; owedEnd: number; items: { name: string; paid: number; principalEnd: number | null }[] }
  cards: { billed: number; paid: number; outstandingEnd: number; items: { name: string; billed: number; paid: number; outstandingEnd: number }[] }
  otherDebt: number | null           // legacy "Other debts" only exist as today's balance, so they're only shown for the current month
  savings: { contributions: number; withdrawals: number; interest: number; net: number; items: Slice[] }
  investments: { total: number; items: Slice[] }
  totals: { income: number; expenses: number; loanRepayments: number; savings: number; investments: number; liabilitiesEnd: number; cashLeftOver: number; availableCash: number | null }
}

const by = (rows: { k: string; v: number }[]): Slice[] => {
  const m = new Map<string, number>()
  for (const r of rows) m.set(r.k, round2((m.get(r.k) ?? 0) + r.v))
  return [...m.entries()].filter(([, v]) => Math.abs(v) > 0.004).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
}
const sum = (xs: number[]) => round2(xs.reduce((s, x) => s + x, 0))

export function monthlySummary(input: MonthInput, monthKey: string, today: string): MonthSummary {
  const month = monthKey.slice(0, 7)                                         // accepts 'YYYY-MM' or any date in the month
  const fin = input.fin ?? EMPTY_FINANCE
  const inMonth = (d: unknown) => str(d).startsWith(month)
  const asOf = monthEnd(month) < today ? monthEnd(month) : today          // never look past today
  const isCurrent = today.startsWith(month)

  // ── income / expenses / investments from cash-flow transactions
  const tx = input.transactions.filter((t) => inMonth(t.occurred_on))
  const incomeRows = tx.filter((t) => t.kind === 'income' && !isTransfer(t))
  const bankExpRows = tx.filter((t) => t.kind === 'expense' && !isTransfer(t))
  const invRows = tx.filter((t) => t.kind === 'expense' && isInvestment(t))
  const cardTx = fin.cardTxns.filter((t) => inMonth(t.txn_date))
  const bank = sum(bankExpRows.map((t) => num(t.amount)))
  const cardSpend = sum(cardTx.map((t) => signed(toTxn(t))))
  const expenseItems = by([
    ...bankExpRows.map((t) => ({ k: str(t.category), v: num(t.amount) })),
    ...cardTx.map((t) => ({ k: str(t.category), v: signed(toTxn(t)) })),
  ])

  // ── loans
  const loanItems: MonthSummary['loans']['items'] = []
  let emiPaid = 0, interest = 0, prepaid = 0, principalEnd = 0, owedEnd = 0
  for (const l of fin.loans) {
    const loan = toLoan(l), pays = fin.loanPayments.filter((p) => p.loan_id === l.id).map(toPayment)
    const res = simulateLoan(loan, pays, today)
    const emi = pays.filter((p) => p.kind === 'emi' && inMonth(p.paid_on))
    const pre = pays.filter((p) => p.kind === 'prepayment' && inMonth(p.paid_on))
    const e = sum(emi.map((p) => p.amount)), pr = sum(pre.map((p) => p.amount))
    for (const row of res.rows) {
      if (row.paid <= 0) continue
      const share = sum(emi.filter((p) => p.for_due_date === row.dueDate).map((p) => p.amount)) / row.paid
      interest += row.interest * share
    }
    emiPaid += e; prepaid += pr
    const pos = loanAsOf(loan, pays, asOf)
    if (pos) { principalEnd += pos.principal; owedEnd += pos.owed }
    loanItems.push({ name: str(l.name), paid: round2(e + pr), principalEnd: pos ? pos.principal : null })
  }

  // ── credit cards
  const cardItems: MonthSummary['cards']['items'] = []
  let billed = 0, cardPaid = 0, cardOut = 0
  for (const c of fin.cards) {
    const card = toCard(c)
    const txns = fin.cardTxns.filter((t) => t.card_id === c.id).map(toTxn), pays = fin.cardPays.filter((p) => p.card_id === c.id).map(toPay)
    const res = computeCard(card, txns, pays, today)
    const b = sum(res.statements.filter((s) => s.generated && s.month && s.statementDate!.startsWith(month)).map((s) => s.total))
    const p = sum(pays.filter((x) => inMonth(x.paid_on)).map((x) => x.amount))
    const out = cardOwedAsOf(card, txns, pays, asOf)
    billed += b; cardPaid += p; cardOut += out
    cardItems.push({ name: str(c.name), billed: b, paid: p, outstandingEnd: out })
  }

  // ── savings goals (transfers, never income/expense)
  const goals = fin.goals.map(toGoal), entries = fin.goalEntries.map(toEntry)
  const mEntries = entries.filter((e) => inMonth(e.entry_date))
  const contributions = sum(mEntries.filter((e) => e.kind === 'contribution').map((e) => e.amount))
  const withdrawals = sum(mEntries.filter((e) => e.kind === 'withdrawal').map((e) => e.amount))
  const goalInterest = sum(mEntries.filter((e) => e.kind === 'interest').map((e) => e.amount))
  const investments = by(invRows.map((t) => ({ k: str(t.category).replace('Investment: ', ''), v: num(t.amount) })))
  const investTotal = sum(invRows.map((t) => num(t.amount)))

  const otherDebt = isCurrent ? sum(input.liabilities.map((l) => num(l.outstanding))) : null
  const incomeTotal = sum(incomeRows.map((t) => num(t.amount)))
  const loanTotal = round2(emiPaid + prepaid)
  const savingsNet = round2(contributions - withdrawals)
  const cashLeftOver = round2(incomeTotal - bank - cardPaid - loanTotal - savingsNet - investTotal)

  let availableCash: number | null = null
  if (isCurrent) {
    availableCash = sum(effectiveAccounts(input.accounts, goals, entries).filter((a) => ['savings', 'current', 'cash'].includes(str(a.kind))).map((a) => num(a.balance)))
  }

  return {
    month, isCurrent,
    income: { total: incomeTotal, items: by(incomeRows.map((t) => ({ k: str(t.category), v: num(t.amount) }))) },
    expenses: { bank, card: cardSpend, total: round2(bank + cardSpend), items: expenseItems },
    loans: { emiPaid: round2(emiPaid), interest: round2(interest), principal: round2(emiPaid - interest), prepaid: round2(prepaid), total: loanTotal, principalEnd: round2(principalEnd), owedEnd: round2(owedEnd), items: loanItems },
    cards: { billed: round2(billed), paid: round2(cardPaid), outstandingEnd: round2(cardOut), items: cardItems },
    otherDebt,
    savings: { contributions, withdrawals, interest: goalInterest, net: savingsNet, items: contributionsInMonth(goals, entries, month) },
    investments: { total: investTotal, items: investments },
    totals: {
      income: incomeTotal, expenses: round2(bank + cardSpend), loanRepayments: loanTotal, savings: savingsNet, investments: investTotal,
      liabilitiesEnd: round2(owedEnd + cardOut + (otherDebt ?? 0)), cashLeftOver, availableCash,
    },
  }
}

/** The 12 months of a calendar year (future months are returned empty-ish; callers can hide them). */
export function yearSeries(input: MonthInput, year: number, today: string): MonthSummary[] {
  return Array.from({ length: 12 }, (_, i) => monthlySummary(input, `${year}-${String(i + 1).padStart(2, '0')}`, today))
}

export function yearTotals(series: MonthSummary[]) {
  const t = (f: (m: MonthSummary) => number) => round2(series.reduce((s, m) => s + f(m), 0))
  return {
    income: t((m) => m.totals.income), expenses: t((m) => m.totals.expenses), loanRepayments: t((m) => m.totals.loanRepayments),
    savings: t((m) => m.totals.savings), investments: t((m) => m.totals.investments), cardBilled: t((m) => m.cards.billed),
    cashLeftOver: t((m) => m.totals.cashLeftOver),
    saveAndInvest: t((m) => m.totals.savings + m.totals.investments),
  }
}

export const compareRows = (a: MonthSummary, b: MonthSummary) => ([
  ['Income', a.totals.income, b.totals.income],
  ['Spending', a.totals.expenses, b.totals.expenses],
  ['Loan repayments', a.totals.loanRepayments, b.totals.loanRepayments],
  ['Credit card bills generated', a.cards.billed, b.cards.billed],
  ['Credit card payments', a.cards.paid, b.cards.paid],
  ['Savings (net)', a.totals.savings, b.totals.savings],
  ['Investments', a.totals.investments, b.totals.investments],
  ['Cash left over', a.totals.cashLeftOver, b.totals.cashLeftOver],
  ['Liabilities at month end', a.totals.liabilitiesEnd, b.totals.liabilitiesEnd],
] as [string, number, number][]).map(([label, current, previous]) => ({ label, current, previous, delta: round2(current - previous) }))

/** Savings-goal completion at the end of a month, for the progress-over-time chart. */
export function goalProgressAt(fin: FinanceData, month: string, today: string) {
  const asOf = monthEnd(month) < today ? monthEnd(month) : today
  const entries = fin.goalEntries.map(toEntry)
  return fin.goals.map(toGoal).map((g) => ({ name: g.name, pct: g.target_amount > 0 ? Math.min(100, (goalBalanceAsOf(g, entries, asOf) / g.target_amount) * 100) : 0 }))
}
export { addMonths }
