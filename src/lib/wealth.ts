import type { RecordRow } from '../data/types'
import { isoDay, num, str } from './analytics'
import { computeCard, signed, toCard, toPay, toTxn } from './cards'
import { EPS } from './dates'
import { simulateLoan, toLoan, toPayment } from './loans'
import { effectiveAccounts, goalBalance, standaloneGoals, toEntry, toGoal } from './savings'

/** Everything the month-wise trackers add. All optional so older callers/tests keep working. */
export interface FinanceData {
  loans: RecordRow[]; loanPayments: RecordRow[]
  cards: RecordRow[]; cardTxns: RecordRow[]; cardPays: RecordRow[]
  goals: RecordRow[]; goalEntries: RecordRow[]
}
export const EMPTY_FINANCE: FinanceData = { loans: [], loanPayments: [], cards: [], cardTxns: [], cardPays: [], goals: [], goalEntries: [] }

/**
 * Wealth maths. Single source of truth for net worth.
 *
 * NO DOUBLE COUNTING: each asset lives in exactly one table.
 *   cash-like money  -> accounts        (savings, current, fixed deposit, emergency fund, cash)
 *   market assets    -> holdings        (stock, mutual fund, equity comp, gold, silver, other metal, other)
 *   money owed       -> liabilities
 * net worth = accounts + holdings (vested only) - liabilities.
 * Transactions are cash-flow records and are never added to net worth.
 * Unvested equity is reported separately and excluded from net worth.
 */
export const ASSET_CLASS_LABEL: Record<string, string> = {
  stock: 'Direct stocks', mutual_fund: 'Mutual funds', equity_comp: 'Company equity (ESOP/RSU)',
  gold: 'Gold', silver: 'Silver', other_metal: 'Other metals', other: 'Other investments',
}
export const ACCOUNT_KIND_LABEL: Record<string, string> = {
  savings: 'Savings accounts', current: 'Current accounts', fixed_deposit: 'Fixed deposits',
  emergency_fund: 'Emergency fund', cash: 'Cash in hand',
}
export const LIABILITY_KIND_LABEL: Record<string, string> = {
  home_loan: 'Home loan', car_loan: 'Car loan', education_loan: 'Education loan',
  personal_loan: 'Personal loan', credit_card: 'Credit cards', other: 'Other debt',
}
/**
 * Cash-flow categories that are NOT spending: moving money between your own pots, or settling things tracked elsewhere
 * (loan EMIs live in Loans, card bills in Credit cards, savings in Savings goals).
 */
export const INVESTMENT_CATEGORIES = ['Investment: SIP / mutual fund', 'Investment: stocks', 'Investment: other']
export const TRANSFER_CATEGORIES = ['Savings/Investing transfer', 'Loan EMI', 'Credit card bill payment', ...INVESTMENT_CATEGORIES]
export const isTransfer = (r: RecordRow) => TRANSFER_CATEGORIES.includes(str(r.category))
export const isInvestment = (r: RecordRow) => INVESTMENT_CATEGORIES.includes(str(r.category))

export interface Slice { name: string; value: number }
const sumBy = (rows: RecordRow[], key: (r: RecordRow) => string, val: (r: RecordRow) => number, labels: Record<string, string>): Slice[] => {
  const m = new Map<string, number>()
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + val(r))
  return [...m.entries()].filter(([, v]) => v > 0).map(([k, v]) => ({ name: labels[k] ?? k, value: round(v) })).sort((a, b) => b.value - a.value)
}
const round = (n: number) => Math.round(n * 100) / 100

/** Value of a holding today: vested units x (price - strike). Never negative (underwater options are worth 0). */
export function holdingValue(h: RecordRow): number {
  return num(h.quantity) * Math.max(0, num(h.current_price) - num(h.strike_price))
}
export const holdingCost = (h: RecordRow) => num(h.quantity) * num(h.avg_cost)
export const unvestedValue = (h: RecordRow) => num(h.unvested_quantity) * Math.max(0, num(h.current_price) - num(h.strike_price))

export function computeWealth(
  accountsIn: RecordRow[], holdings: RecordRow[], liabilities: RecordRow[], transactions: RecordRow[] = [], now = new Date(),
  fin: FinanceData = EMPTY_FINANCE,
) {
  const today = isoDay(now)
  const goals = fin.goals.map(toGoal)
  const entries = fin.goalEntries.map(toEntry)
  const accounts = effectiveAccounts(accountsIn, goals, entries)
  const standalone = standaloneGoals(goals, accountsIn)
  const goalsCash = standalone.reduce((s, g) => s + goalBalance(g, entries), 0)

  const cash = accounts.reduce((s, a) => s + num(a.balance), 0) + goalsCash
  const invested = holdings.reduce((s, h) => s + holdingValue(h), 0)
  const costBasis = holdings.reduce((s, h) => s + holdingCost(h), 0)
  const totalAssets = cash + invested

  // tracked loans (principal + unpaid interest) and credit cards (billed + unbilled)
  const loanDebts = fin.loans.map((l) => ({ name: str(l.name), value: simulateLoan(toLoan(l), fin.loanPayments.filter((p) => p.loan_id === l.id).map(toPayment), today).totalOwed }))
  const cardDebts = fin.cards.map((c) => ({
    name: str(c.name),
    value: Math.max(0, computeCard(toCard(c), fin.cardTxns.filter((t) => t.card_id === c.id).map(toTxn), fin.cardPays.filter((p) => p.card_id === c.id).map(toPay), today).outstanding),
  }))
  const otherDebt = liabilities.reduce((s, l) => s + num(l.outstanding), 0)
  const totalLiabilities = otherDebt + loanDebts.reduce((s, d) => s + d.value, 0) + cardDebts.reduce((s, d) => s + d.value, 0)
  const netWorth = totalAssets - totalLiabilities

  const cashLabels = Object.fromEntries(Object.entries(ACCOUNT_KIND_LABEL).map(([k, v]) => [`cash:${k}`, v]))
  const goalSlices: Slice[] = standalone.map((g) => ({ name: `Goal: ${g.name}`, value: round(goalBalance(g, entries)) })).filter((s) => s.value > 0)
  const assetAllocation: Slice[] = [
    ...sumBy(accounts, (a) => `cash:${str(a.kind)}`, (a) => num(a.balance), cashLabels),
    ...goalSlices,
    ...sumBy(holdings, (h) => str(h.asset_class), holdingValue, ASSET_CLASS_LABEL),
  ].sort((a, b) => b.value - a.value)
  const assetGroups: Slice[] = [
    { name: 'Cash & deposits', value: round(cash) },
    { name: 'Stocks & funds', value: round(holdings.filter((h) => ['stock', 'mutual_fund'].includes(str(h.asset_class))).reduce((s, h) => s + holdingValue(h), 0)) },
    { name: 'Company equity', value: round(holdings.filter((h) => h.asset_class === 'equity_comp').reduce((s, h) => s + holdingValue(h), 0)) },
    { name: 'Metals', value: round(holdings.filter((h) => ['gold', 'silver', 'other_metal'].includes(str(h.asset_class))).reduce((s, h) => s + holdingValue(h), 0)) },
    { name: 'Other', value: round(holdings.filter((h) => h.asset_class === 'other').reduce((s, h) => s + holdingValue(h), 0)) },
  ].filter((s) => s.value > 0)

  const investmentAllocation = sumBy(holdings, (h) => str(h.asset_class), holdingValue, ASSET_CLASS_LABEL)
  const debtAllocation: Slice[] = [
    ...loanDebts.map((d) => ({ name: d.name, value: round(d.value) })),
    ...cardDebts.map((d) => ({ name: d.name, value: round(d.value) })),
    ...sumBy(liabilities, (l) => str(l.kind), (l) => num(l.outstanding), LIABILITY_KIND_LABEL),
  ].filter((s) => s.value > 0).sort((a, b) => b.value - a.value)
  const savingsAllocation: Slice[] = [...sumBy(accounts, (a) => str(a.kind), (a) => num(a.balance), ACCOUNT_KIND_LABEL), ...goalSlices].sort((a, b) => b.value - a.value)

  // Cash flow over the last 3 months. Spending = bank expenses (excluding transfers) + card purchases net of refunds + loan EMIs.
  // Card BILL PAYMENTS are deliberately absent: the purchases already count.
  const startIso = isoDay(new Date(now.getFullYear(), now.getMonth() - 2, 1))
  const recent = transactions.filter((t) => str(t.occurred_on) >= startIso && !isTransfer(t))
  const income3 = recent.filter((t) => t.kind === 'income').reduce((s, t) => s + num(t.amount), 0)
  const bankExp = recent.filter((t) => t.kind === 'expense').reduce((s, t) => s + num(t.amount), 0)
  const cardSpend = fin.cardTxns.filter((t) => str(t.txn_date) >= startIso).reduce((s, t) => s + signed(toTxn(t)), 0)
  const emiPaid = fin.loanPayments.filter((p) => p.kind === 'emi' && str(p.paid_on) >= startIso).reduce((s, p) => s + num(p.amount), 0)
  const expense3 = bankExp + cardSpend + emiPaid
  const months = new Set([
    ...recent.map((t) => str(t.occurred_on).slice(0, 7)),
    ...fin.cardTxns.filter((t) => str(t.txn_date) >= startIso).map((t) => str(t.txn_date).slice(0, 7)),
    ...fin.loanPayments.filter((p) => p.kind === 'emi' && str(p.paid_on) >= startIso).map((p) => str(p.paid_on).slice(0, 7)),
  ]).size || 1
  const avgMonthlyExpense = expense3 / months

  const emergencyGoals = goals.filter((g) => g.is_emergency_fund)
  const heldIds = new Set(emergencyGoals.map((g) => g.account_id).filter(Boolean))
  const emergencyFund =
    emergencyGoals.reduce((s, g) => s + goalBalance(g, entries), 0) +
    accounts.filter((a) => a.kind === 'emergency_fund' && !heldIds.has(a.id)).reduce((s, a) => s + num(a.balance), 0)

  const monthlyDebtPayments = liabilities.reduce((s, l) => s + num(l.monthly_payment), 0) + fin.loans.reduce((s, l) => s + (l.status === 'closed' ? 0 : num(l.emi_amount)), 0)

  return {
    cash, invested, costBasis, totalAssets, totalLiabilities, netWorth,
    unrealisedGain: invested - costBasis,
    unvested: holdings.reduce((s, h) => s + unvestedValue(h), 0),
    assetAllocation, assetGroups, investmentAllocation, debtAllocation, savingsAllocation,
    emergencyFund,
    emergencyMonths: avgMonthlyExpense > EPS ? emergencyFund / avgMonthlyExpense : null,
    avgMonthlyExpense,
    savingsRate: income3 > 0 ? (income3 - expense3) / income3 : null,
    monthlyDebtPayments,
    loanDebt: loanDebts.reduce((s, d) => s + d.value, 0),
    cardDebt: cardDebts.reduce((s, d) => s + d.value, 0),
  }
}
export type Wealth = ReturnType<typeof computeWealth>

export const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0)
