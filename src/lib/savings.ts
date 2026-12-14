import type { RecordRow } from '../data/types'
import { addMonths, EPS, firstOfMonth, monthEnd, round2 } from './dates'

/**
 * Savings goals: balance = initial balance + contributions - withdrawals + interest, all derived from the entries.
 * Moves between your own accounts and a goal are TRANSFERS: they are never income or expense.
 *
 * Avoiding double counting in net worth:
 *  - a goal with `account_id` set says "this money is held inside that account" -> the account already counts it, the goal does not
 *    (unless that account isn't visible to the viewer, in which case the goal counts so the money doesn't vanish)
 *  - a goal with no account is a standalone pot and counts in net worth
 *  - an entry with `other_account_id` moves money from (contribution) / to (withdrawal) that account, so net worth is unchanged
 */
export interface Goal {
  id: string; name: string; account_id: string | null; target_amount: number; initial_balance: number
  target_date: string | null; monthly_target: number | null; is_emergency_fund: boolean
}
export interface GoalEntry { id: string; goal_id: string; kind: 'contribution' | 'withdrawal' | 'interest'; entry_date: string; amount: number; other_account_id: string | null; note: string }

export const toGoal = (r: RecordRow): Goal => ({
  id: r.id, name: String(r.name), account_id: r.account_id ? String(r.account_id) : null, target_amount: Number(r.target_amount),
  initial_balance: Number(r.initial_balance), target_date: r.target_date ? String(r.target_date) : null,
  monthly_target: r.monthly_target == null || r.monthly_target === '' ? null : Number(r.monthly_target), is_emergency_fund: r.is_emergency_fund === true,
})
export const toEntry = (r: RecordRow): GoalEntry => ({
  id: r.id, goal_id: String(r.goal_id), kind: r.kind as GoalEntry['kind'], entry_date: String(r.entry_date), amount: Number(r.amount),
  other_account_id: r.other_account_id ? String(r.other_account_id) : null, note: String(r.note ?? ''),
})

const delta = (e: GoalEntry) => (e.kind === 'withdrawal' ? -e.amount : e.amount)

export interface MonthRow { month: string; contributed: number; withdrawn: number; interest: number; net: number; balance: number; targetMet: boolean | null }
export interface GoalStats {
  contributions: number; withdrawals: number; interest: number
  balance: number; remaining: number; pct: number
  monthly: MonthRow[]                // oldest first, continuous from first activity to this month
  avgMonthlyNet: number              // average net saving over the last 3 months (incl. zero months)
  estimatedCompletion: string | null // month the target is reached at the recent pace
  neededPerMonth: number | null      // to hit the target date
  reached: boolean
}

export const goalBalance = (g: Goal, entries: GoalEntry[]) => round2(g.initial_balance + entries.filter((e) => e.goal_id === g.id).reduce((s, e) => s + delta(e), 0))
export const goalBalanceAsOf = (g: Goal, entries: GoalEntry[], asOf: string) =>
  round2(g.initial_balance + entries.filter((e) => e.goal_id === g.id && e.entry_date <= asOf).reduce((s, e) => s + delta(e), 0))

export function goalStats(g: Goal, all: GoalEntry[], today: string): GoalStats {
  const entries = all.filter((e) => e.goal_id === g.id)
  const sum = (k: GoalEntry['kind']) => round2(entries.filter((e) => e.kind === k).reduce((s, e) => s + e.amount, 0))
  const contributions = sum('contribution'), withdrawals = sum('withdrawal'), interest = sum('interest')
  const balance = round2(g.initial_balance + contributions - withdrawals + interest)
  const remaining = round2(Math.max(0, g.target_amount - balance))
  const pct = g.target_amount > 0 ? Math.min(100, (balance / g.target_amount) * 100) : 0

  const thisMonth = firstOfMonth(today)
  const startMonth = entries.length ? firstOfMonth(entries.map((e) => e.entry_date).sort()[0]) : thisMonth
  const monthly: MonthRow[] = []
  let running = g.initial_balance
  for (let m = startMonth; m <= thisMonth; m = addMonths(m, 1)) {
    const inM = entries.filter((e) => e.entry_date.startsWith(m.slice(0, 7)))
    const c = round2(inM.filter((e) => e.kind === 'contribution').reduce((s, e) => s + e.amount, 0))
    const w = round2(inM.filter((e) => e.kind === 'withdrawal').reduce((s, e) => s + e.amount, 0))
    const i = round2(inM.filter((e) => e.kind === 'interest').reduce((s, e) => s + e.amount, 0))
    running = round2(running + c - w + i)
    monthly.push({ month: m.slice(0, 7), contributed: c, withdrawn: w, interest: i, net: round2(c - w + i), balance: running, targetMet: g.monthly_target ? c >= g.monthly_target - EPS : null })
  }
  const last3 = monthly.slice(-3)
  const avgMonthlyNet = last3.length ? round2(last3.reduce((s, r) => s + r.net, 0) / last3.length) : 0
  const reached = g.target_amount > 0 && balance >= g.target_amount - EPS
  let estimatedCompletion: string | null = null
  if (!reached && g.target_amount > 0 && avgMonthlyNet > EPS) estimatedCompletion = addMonths(thisMonth, Math.ceil(remaining / avgMonthlyNet)).slice(0, 7)
  let neededPerMonth: number | null = null
  if (!reached && g.target_date && g.target_date > today) {
    const monthsLeft = Math.max(1, (Number(g.target_date.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(g.target_date.slice(5, 7)) - Number(today.slice(5, 7)))
    neededPerMonth = round2(remaining / monthsLeft)
  }
  return { contributions, withdrawals, interest, balance, remaining, pct, monthly, avgMonthlyNet, estimatedCompletion, neededPerMonth, reached }
}

/** Accounts with their balance adjusted for goal entries (transfers in/out, interest on earmarked money). */
export function effectiveAccounts(accounts: RecordRow[], goals: Goal[], entries: GoalEntry[]): RecordRow[] {
  const byGoal = new Map(goals.map((g) => [g.id, g]))
  const adj = new Map<string, number>()
  const add = (id: string | null, v: number) => { if (id) adj.set(id, (adj.get(id) ?? 0) + v) }
  for (const e of entries) {
    const g = byGoal.get(e.goal_id)
    if (!g) continue
    if (e.kind === 'contribution') { add(g.account_id, e.amount); add(e.other_account_id, -e.amount) }
    else if (e.kind === 'withdrawal') { add(g.account_id, -e.amount); add(e.other_account_id, e.amount) }
    else add(g.account_id, e.amount)
  }
  return accounts.map((a) => (adj.has(a.id) ? ({ ...a, balance: round2(Number(a.balance) + adj.get(a.id)!) } as RecordRow) : a))
}

/** Goals that count on their own in net worth (not held inside a visible account). */
export const standaloneGoals = (goals: Goal[], accounts: RecordRow[]) => {
  const ids = new Set(accounts.map((a) => a.id))
  return goals.filter((g) => !g.account_id || !ids.has(g.account_id))
}

/** Total contributed in one month, per goal name (for the monthly overview). */
export function contributionsInMonth(goals: Goal[], entries: GoalEntry[], month: string) {
  const names = new Map(goals.map((g) => [g.id, g.name]))
  const m = new Map<string, number>()
  for (const e of entries) if (e.kind === 'contribution' && e.entry_date.startsWith(month)) m.set(names.get(e.goal_id) ?? 'Goal', round2((m.get(names.get(e.goal_id) ?? 'Goal') ?? 0) + e.amount))
  return [...m.entries()].map(([name, value]) => ({ name, value }))
}
export { monthEnd }
