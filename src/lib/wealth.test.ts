import { describe, expect, it } from 'vitest'
import type { RecordRow } from '../data/types'
import { computeWealth, holdingValue } from './wealth'

const r = (o: Record<string, unknown>) => o as unknown as RecordRow
const accounts = [
  r({ kind: 'savings', balance: 1000 }),
  r({ kind: 'fixed_deposit', balance: 5000 }),
  r({ kind: 'emergency_fund', balance: 3000 }),
]
const holdings = [
  r({ asset_class: 'stock', quantity: 10, current_price: 100, avg_cost: 80 }),                          // 1000
  r({ asset_class: 'mutual_fund', quantity: 5, current_price: 200, avg_cost: 150 }),                    // 1000
  r({ asset_class: 'equity_comp', quantity: 100, unvested_quantity: 100, current_price: 50, strike_price: 20 }), // 3000 vested, 3000 unvested
  r({ asset_class: 'gold', quantity: 10, current_price: 60, avg_cost: 50 }),                            // 600
  r({ asset_class: 'equity_comp', quantity: 10, current_price: 5, strike_price: 10 }),                  // underwater => 0
]
const liabilities = [r({ kind: 'home_loan', outstanding: 2500, monthly_payment: 100 }), r({ kind: 'credit_card', outstanding: 500 })]
const now = new Date(2026, 5, 15)
const tx = [
  r({ kind: 'income', amount: 3000, occurred_on: '2026-06-01', category: 'Salary' }),
  r({ kind: 'expense', amount: 1000, occurred_on: '2026-06-05', category: 'Rent' }),
  r({ kind: 'expense', amount: 1500, occurred_on: '2026-06-06', category: 'Savings/Investing transfer' }), // must be ignored
]

describe('wealth', () => {
  const w = computeWealth(accounts, holdings, liabilities, tx, now)

  it('computes net worth from the records only', () => {
    expect(w.cash).toBe(9000)
    expect(w.invested).toBe(5600)
    expect(w.totalAssets).toBe(14600)
    expect(w.totalLiabilities).toBe(3000)
    expect(w.netWorth).toBe(11600)
  })
  it('excludes unvested equity and underwater options from net worth', () => {
    expect(holdingValue(holdings[2])).toBe(3000)
    expect(holdingValue(holdings[4])).toBe(0)
    expect(w.unvested).toBe(3000)
  })
  it('never double counts: every allocation view sums to the same underlying totals', () => {
    const sum = (a: { value: number }[]) => a.reduce((s, x) => s + x.value, 0)
    expect(sum(w.assetAllocation)).toBeCloseTo(w.totalAssets)
    expect(sum(w.assetGroups)).toBeCloseTo(w.totalAssets)
    expect(sum(w.savingsAllocation)).toBeCloseTo(w.cash)          // emergency fund counted once, inside cash
    expect(sum(w.investmentAllocation)).toBeCloseTo(w.invested)
    expect(sum(w.debtAllocation)).toBeCloseTo(w.totalLiabilities)
    expect(w.cash + w.invested).toBeCloseTo(w.totalAssets)
  })
  it('does not count cash-flow transactions in net worth', () => {
    expect(computeWealth(accounts, holdings, liabilities, [], now).netWorth).toBe(w.netWorth)
  })
  it('ignores internal transfers in savings rate and emergency-fund coverage', () => {
    expect(w.savingsRate).toBeCloseTo((3000 - 1000) / 3000)
    expect(w.avgMonthlyExpense).toBe(1000)
    expect(w.emergencyMonths).toBe(3)
  })
  it('reports unrealised gain on cost basis', () => {
    // cost: 10*80 + 5*150 + 0 + 10*50 + 0 = 2050 ; value 5600
    expect(w.costBasis).toBe(2050)
    expect(w.unrealisedGain).toBe(3550)
  })
  it('handles empty data without NaN', () => {
    const e = computeWealth([], [], [])
    expect(e.netWorth).toBe(0)
    expect(e.savingsRate).toBeNull()
    expect(e.emergencyMonths).toBeNull()
    expect(e.assetAllocation).toEqual([])
  })
})
