import { describe, expect, it } from 'vitest'
import type { RecordRow } from '../data/types'
import { contributionsInMonth, effectiveAccounts, goalBalanceAsOf, goalStats, standaloneGoals, type Goal, type GoalEntry } from './savings'

const goal: Goal = { id: 'g1', name: 'Emergency Fund', account_id: null, target_amount: 700000, initial_balance: 200000, target_date: '2027-12-31', monthly_target: 15000, is_emergency_fund: true }
let n = 0
const e = (kind: GoalEntry['kind'], entry_date: string, amount: number, other: string | null = null, goal_id = 'g1'): GoalEntry => ({ id: String(++n), goal_id, kind, entry_date, amount, other_account_id: other, note: '' })
const acct = (id: string, balance: number) => ({ id, balance, name: id, kind: 'savings' }) as unknown as RecordRow

describe('savings goal', () => {
  it('the Emergency Fund example: 2,00,000 + 15,000 + 20,000 + 10,000', () => {
    const s = goalStats(goal, [e('contribution', '2026-10-10', 15000), e('contribution', '2026-11-10', 20000), e('contribution', '2026-12-10', 10000)], '2026-12-20')
    expect(s.contributions).toBe(45000)
    expect(s.balance).toBe(245000)
    expect(s.remaining).toBe(455000)
    expect(s.pct).toBeCloseTo(35, 5)
    expect(s.monthly.map((m) => [m.month, m.contributed, m.balance])).toEqual([['2026-10', 15000, 215000], ['2026-11', 20000, 235000], ['2026-12', 10000, 245000]])
  })
  it('handles withdrawals and interest separately', () => {
    const s = goalStats(goal, [e('contribution', '2026-12-01', 10000), e('withdrawal', '2026-12-05', 4000), e('interest', '2026-12-31', 500)], '2026-12-31')
    expect([s.contributions, s.withdrawals, s.interest, s.balance]).toEqual([10000, 4000, 500, 206500])
  })
  it('flags months that miss the monthly target, fills empty months, and estimates completion', () => {
    const s = goalStats(goal, [e('contribution', '2026-10-10', 15000), e('contribution', '2026-12-10', 5000)], '2026-12-20')
    expect(s.monthly.map((m) => [m.month, m.targetMet])).toEqual([['2026-10', true], ['2026-11', false], ['2026-12', false]])
    expect(s.avgMonthlyNet).toBeCloseTo(6666.67, 2)
    expect(s.estimatedCompletion).not.toBeNull()
    expect(s.neededPerMonth).toBeGreaterThan(0)
  })
  it('editing or deleting an entry recalculates the balance', () => {
    const a = e('contribution', '2026-10-10', 15000), b = e('contribution', '2026-11-10', 20000)
    expect(goalStats(goal, [a, b], '2026-11-30').balance).toBe(235000)
    expect(goalStats(goal, [a], '2026-11-30').balance).toBe(215000)
    expect(goalStats(goal, [a, { ...b, amount: 25000 }], '2026-11-30').balance).toBe(240000)
  })
  it('reports a reached goal and never a negative remaining', () => {
    const s = goalStats({ ...goal, initial_balance: 800000 }, [], '2026-12-01')
    expect(s.reached).toBe(true); expect(s.remaining).toBe(0); expect(s.pct).toBe(100)
  })
  it('gives the balance at a past date', () => {
    const es = [e('contribution', '2026-10-10', 15000), e('contribution', '2026-12-10', 10000)]
    expect(goalBalanceAsOf(goal, es, '2026-11-30')).toBe(215000)
    expect(goalBalanceAsOf(goal, es, '2026-12-31')).toBe(225000)
  })
  it('sums contributions per goal for a month', () => {
    const g2: Goal = { ...goal, id: 'g2', name: 'Wedding Fund' }
    const out = contributionsInMonth([goal, g2], [e('contribution', '2026-12-02', 100), e('contribution', '2026-12-03', 50, null, 'g2'), e('withdrawal', '2026-12-04', 999), e('contribution', '2026-11-30', 7)], '2026-12')
    expect(out).toEqual([{ name: 'Emergency Fund', value: 100 }, { name: 'Wedding Fund', value: 50 }])
  })
})

describe('transfers and net-worth safety', () => {
  const accounts = [acct('hdfc', 100000), acct('sbi', 50000)]
  const sum = (rows: RecordRow[], goals: Goal[], entries: GoalEntry[]) => {
    const eff = effectiveAccounts(rows, goals, entries)
    const standalone = standaloneGoals(goals, rows)
    return eff.reduce((s, a) => s + Number(a.balance), 0) + standalone.reduce((s, g) => s + goalBalanceAsOf(g, entries, '2099-01-01'), 0)
  }
  it('a contribution from an account to a standalone goal is a transfer: net worth unchanged', () => {
    const before = sum(accounts, [goal], [])
    const after = sum(accounts, [goal], [e('contribution', '2026-12-01', 15000, 'hdfc')])
    expect(after).toBe(before)
    expect(effectiveAccounts(accounts, [goal], [e('contribution', '2026-12-01', 15000, 'hdfc')]).find((a) => a.id === 'hdfc')!.balance).toBe(85000)
  })
  it('a contribution with no source account is new money', () => {
    expect(sum(accounts, [goal], [e('contribution', '2026-12-01', 15000)])).toBe(sum(accounts, [goal], []) + 15000)
  })
  it('a goal held inside an account is not counted twice', () => {
    const held: Goal = { ...goal, account_id: 'sbi', initial_balance: 0 }
    // contribution from hdfc into the goal that lives in sbi: hdfc -15000, sbi +15000, goal itself not added again
    const entries = [e('contribution', '2026-12-01', 15000, 'hdfc')]
    const eff = effectiveAccounts(accounts, [held], entries)
    expect(eff.find((a) => a.id === 'hdfc')!.balance).toBe(85000)
    expect(eff.find((a) => a.id === 'sbi')!.balance).toBe(65000)
    expect(standaloneGoals([held], accounts)).toHaveLength(0)
    expect(sum(accounts, [held], entries)).toBe(150000)
  })
  it('if the held-in account is not visible, the goal counts on its own', () => {
    const held: Goal = { ...goal, account_id: 'someone-elses-private-account' }
    expect(standaloneGoals([held], accounts)).toHaveLength(1)
  })
  it('withdrawal to an account moves money back; interest on a held goal raises the account', () => {
    const entries = [e('contribution', '2026-12-01', 10000, 'hdfc'), e('withdrawal', '2026-12-10', 4000, 'hdfc')]
    expect(effectiveAccounts(accounts, [goal], entries).find((a) => a.id === 'hdfc')!.balance).toBe(94000)
    const held: Goal = { ...goal, account_id: 'sbi', initial_balance: 0 }
    expect(effectiveAccounts(accounts, [held], [e('interest', '2026-12-31', 300)]).find((a) => a.id === 'sbi')!.balance).toBe(50300)
  })
})
