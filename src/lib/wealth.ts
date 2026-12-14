import type { RecordRow } from '../data/types'
import { num, str } from './analytics'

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
/** Cash-flow categories that move money between your own pots instead of spending it. */
export const TRANSFER_CATEGORIES = ['Savings/Investing transfer']
export const isTransfer = (r: RecordRow) => TRANSFER_CATEGORIES.includes(str(r.category))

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

export function computeWealth(accounts: RecordRow[], holdings: RecordRow[], liabilities: RecordRow[], transactions: RecordRow[] = [], now = new Date()) {
  const cash = accounts.reduce((s, a) => s + num(a.balance), 0)
  const invested = holdings.reduce((s, h) => s + holdingValue(h), 0)
  const costBasis = holdings.reduce((s, h) => s + holdingCost(h), 0)
  const totalAssets = cash + invested
  const totalLiabilities = liabilities.reduce((s, l) => s + num(l.outstanding), 0)
  const netWorth = totalAssets - totalLiabilities

  const assetAllocation: Slice[] = [
    ...sumBy(accounts, (a) => `cash:${str(a.kind)}`, (a) => num(a.balance), Object.fromEntries(Object.entries(ACCOUNT_KIND_LABEL).map(([k, v]) => [`cash:${k}`, v]))),
    ...sumBy(holdings, (h) => str(h.asset_class), holdingValue, ASSET_CLASS_LABEL),
  ].sort((a, b) => b.value - a.value)
  // Coarser, easier-to-read grouping of the same money: cash vs market assets by type.
  const assetGroups: Slice[] = [
    { name: 'Cash & deposits', value: round(cash) },
    { name: 'Stocks & funds', value: round(holdings.filter((h) => ['stock', 'mutual_fund'].includes(str(h.asset_class))).reduce((s, h) => s + holdingValue(h), 0)) },
    { name: 'Company equity', value: round(holdings.filter((h) => h.asset_class === 'equity_comp').reduce((s, h) => s + holdingValue(h), 0)) },
    { name: 'Metals', value: round(holdings.filter((h) => ['gold', 'silver', 'other_metal'].includes(str(h.asset_class))).reduce((s, h) => s + holdingValue(h), 0)) },
    { name: 'Other', value: round(holdings.filter((h) => h.asset_class === 'other').reduce((s, h) => s + holdingValue(h), 0)) },
  ].filter((s) => s.value > 0)

  const investmentAllocation = sumBy(holdings, (h) => str(h.asset_class), holdingValue, ASSET_CLASS_LABEL)
  const debtAllocation = sumBy(liabilities, (l) => str(l.kind), (l) => num(l.outstanding), LIABILITY_KIND_LABEL)
  const savingsAllocation = sumBy(accounts, (a) => str(a.kind), (a) => num(a.balance), ACCOUNT_KIND_LABEL)

  // Cash flow from real transactions: the last 3 full-or-partial months, excluding internal transfers.
  const start = new Date(now.getFullYear(), now.getMonth() - 2, 1).toISOString().slice(0, 10)
  const recent = transactions.filter((t) => str(t.occurred_on) >= start && !isTransfer(t))
  const income3 = recent.filter((t) => t.kind === 'income').reduce((s, t) => s + num(t.amount), 0)
  const expense3 = recent.filter((t) => t.kind === 'expense').reduce((s, t) => s + num(t.amount), 0)
  const monthsWithData = new Set(recent.map((t) => str(t.occurred_on).slice(0, 7))).size || 1
  const avgMonthlyExpense = expense3 / monthsWithData
  const emergencyFund = accounts.filter((a) => a.kind === 'emergency_fund').reduce((s, a) => s + num(a.balance), 0)

  return {
    cash, invested, costBasis, totalAssets, totalLiabilities, netWorth,
    unrealisedGain: invested - costBasis,
    unvested: holdings.reduce((s, h) => s + unvestedValue(h), 0),
    assetAllocation, assetGroups, investmentAllocation, debtAllocation, savingsAllocation,
    emergencyFund,
    emergencyMonths: avgMonthlyExpense > 0 ? emergencyFund / avgMonthlyExpense : null,
    avgMonthlyExpense,
    savingsRate: income3 > 0 ? (income3 - expense3) / income3 : null,
    monthlyDebtPayments: liabilities.reduce((s, l) => s + num(l.monthly_payment), 0),
  }
}
export type Wealth = ReturnType<typeof computeWealth>

export const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0)
