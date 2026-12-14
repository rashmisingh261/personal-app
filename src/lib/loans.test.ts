import { describe, expect, it } from 'vitest'
import { loanAsOf, simulateLoan, type Loan, type LoanPayment } from './loans'

// 100,000 at 12% p.a. for 12 months. Standard EMI = 8,884.88; first month interest = 1,000.00.
const loan: Loan = {
  original_amount: 100000, interest_rate: 12, tenure_months: 12, emi_amount: 8884.88,
  emi_start_date: '2026-02-05', emi_due_day: 5, outstanding_principal: 100000, balance_as_of: '2026-01-10',
}
let n = 0
const emi = (due: string, amount: number, paid_on = due): LoanPayment => ({ id: String(++n), kind: 'emi', paid_on, amount, for_due_date: due })
const pre = (paid_on: string, amount: number): LoanPayment => ({ id: String(++n), kind: 'prepayment', paid_on, amount, for_due_date: null })
const dues = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 2).padStart(2, '0')}-05`).map((d) => d).slice(0, 11).concat(['2027-01-05'])

describe('loan amortisation', () => {
  it('splits an EMI into interest and principal using the loan rate (not a plain subtraction)', () => {
    const res = simulateLoan(loan, [emi('2026-02-05', 8884.88)], '2026-02-20')
    const first = res.rows[0]
    expect(first.interest).toBe(1000)
    expect(first.principal).toBeCloseTo(7884.88, 2)
    expect(first.remainingPrincipal).toBeCloseTo(92115.12, 2)
    expect(res.currentPrincipal).toBeCloseTo(92115.12, 2)
    expect(res.principalRepaid).toBeCloseTo(7884.88, 2)
    expect(res.interestPaid).toBe(1000)
    expect(first.status).toBe('paid')
  })
  it('second month interest is charged on the reduced balance', () => {
    const res = simulateLoan(loan, [emi('2026-02-05', 8884.88), emi('2026-03-05', 8884.88)], '2026-03-20')
    expect(res.rows[1].interest).toBeCloseTo(921.15, 2)    // 92115.12 * 1%
    expect(res.rows[1].principal).toBeCloseTo(7963.73, 2)
  })
  it('paying every EMI clears the loan with a final adjustment and ~6,618 total interest', () => {
    const res = simulateLoan(loan, dues.map((d) => emi(d, 8884.88)), '2027-02-01')
    expect(res.currentPrincipal).toBeLessThan(1)
    expect(res.interestPaid).toBeGreaterThan(6617); expect(res.interestPaid).toBeLessThan(6620)
    expect(res.emisPaid).toBe(12)
    expect(res.emisRemaining).toBe(0)
    expect(res.completionDate).toBe('2027-01-05')
    expect(res.repaidPct).toBeGreaterThan(99.9)
  })
  it('projects the completion date and remaining EMIs from today when nothing further is paid yet', () => {
    const res = simulateLoan(loan, [emi('2026-02-05', 8884.88)], '2026-02-20')
    expect(res.completionDate).toBe('2027-01-05')
    expect(res.emisRemaining).toBe(11)
    expect(res.emisPaid).toBe(1)
    expect(res.nextDue?.dueDate).toBe('2026-03-05')
    expect(res.nextDue?.status).toBe('pending')
    expect(res.rows[1].projected).toBe(true)
  })
  it('handles a partial EMI payment: interest first, shortfall stays visible', () => {
    const res = simulateLoan(loan, [emi('2026-02-05', 5000)], '2026-02-20')
    const r0 = res.rows[0]
    expect(r0.status).toBe('partial')
    expect(r0.interest).toBe(1000); expect(r0.principal).toBe(4000)
    expect(res.currentPrincipal).toBe(96000)
    expect(res.overdue.count).toBe(1)
    expect(res.overdue.amount).toBeCloseTo(3884.88, 2)
  })
  it('a payment smaller than the interest leaves arrears that keep being owed', () => {
    const res = simulateLoan(loan, [emi('2026-02-05', 500), emi('2026-03-05', 8884.88)], '2026-03-20')
    expect(res.rows[0].interest).toBe(500); expect(res.rows[0].principal).toBe(0); expect(res.rows[0].arrears).toBe(500)
    // month 2: interest 1000 (principal unchanged) + 500 arrears = 1500 owed in interest; EMI clears it and 7384.88 of principal
    expect(res.rows[1].interest).toBe(1500)
    expect(res.rows[1].principal).toBeCloseTo(7384.88, 2)
    expect(res.arrears).toBe(0)
  })
  it('marks overdue vs pending relative to today', () => {
    const res = simulateLoan(loan, [], '2026-03-20')
    expect(res.rows[0].status).toBe('overdue'); expect(res.rows[1].status).toBe('overdue'); expect(res.rows[2].status).toBe('pending')
    expect(res.overdue.count).toBe(2)
    expect(res.currentPrincipal).toBe(100000)
    expect(res.arrears).toBeGreaterThan(1900)
    expect(res.totalOwed).toBeGreaterThan(res.currentPrincipal)
  })
  it('an EMI due today is pending, not overdue', () => {
    expect(simulateLoan(loan, [], '2026-02-05').rows[0].status).toBe('pending')
  })
  it('prepayment reduces principal immediately and reduces future interest', () => {
    const base = simulateLoan(loan, [emi('2026-02-05', 8884.88)], '2026-02-20')
    const withPre = simulateLoan(loan, [emi('2026-02-05', 8884.88), pre('2026-02-10', 20000)], '2026-02-20')
    expect(withPre.currentPrincipal).toBeCloseTo(base.currentPrincipal - 20000, 2)
    expect(withPre.emisRemaining).toBeLessThan(base.emisRemaining)
    expect(withPre.completionDate! < base.completionDate!).toBe(true)
    const m2 = simulateLoan(loan, [emi('2026-02-05', 8884.88), pre('2026-02-10', 20000), emi('2026-03-05', 8884.88)], '2026-03-20')
    // prepaid Feb 10; the Feb 5 -> Mar 5 period has 28 days, 23 of them after the prepayment
    expect(m2.rows[1].interest).toBeCloseTo((92115.12 - 20000 * (23 / 28)) * 0.01, 1)
    expect(m2.rows[1].prepaid).toBe(20000)
  })
  it('a prepayment inside an interest period only reduces that period interest pro-rata', () => {
    // prepay 10,000 exactly half-way through the first period (Jan 5 -> Feb 5 = 31 days, paid Jan 21: 15 of 31 days remain)
    const res = simulateLoan({ ...loan, balance_as_of: '2026-01-05' }, [pre('2026-01-21', 10000)], '2026-01-25')
    const row = res.rows[0]
    const expected = (100000 - 10000 * (15 / 31)) * 0.01
    expect(row.interestAccrued).toBeCloseTo(expected, 1)
  })
  it('editing or deleting a payment recalculates everything (history is derived, not stored)', () => {
    const a = emi('2026-02-05', 8884.88), b = emi('2026-03-05', 8884.88)
    expect(simulateLoan(loan, [a, b], '2026-03-20').currentPrincipal).toBeCloseTo(84151.39, 1)
    expect(simulateLoan(loan, [a], '2026-03-20').rows[1].status).toBe('overdue')   // deleted b
    expect(simulateLoan(loan, [a, { ...b, amount: 4000 }], '2026-03-20').rows[1].status).toBe('partial') // corrected b
  })
  it('a loan entered mid-way counts earlier EMIs as paid and starts from the current principal', () => {
    const mid: Loan = { ...loan, outstanding_principal: 60000, balance_as_of: '2026-06-20' }   // EMIs for Feb–Jun already paid (5)
    const res = simulateLoan(mid, [], '2026-06-25')
    expect(res.emisPaid).toBe(5)
    expect(res.rows[0].dueDate).toBe('2026-07-05')
    expect(res.rows[0].interest).toBe(600)
    expect(res.principalRepaid).toBe(40000)
    expect(res.repaidPct).toBe(40)
  })
  it('flags an EMI that does not even cover the interest', () => {
    const bad = simulateLoan({ ...loan, emi_amount: 500 }, [], '2026-01-15')
    expect(bad.emiCoversInterest).toBe(false)
    expect(bad.completionDate).toBeNull()
  })
  it('clamps due day 31 to short months', () => {
    const l: Loan = { ...loan, emi_start_date: '2026-01-31', emi_due_day: 31, balance_as_of: '2026-01-01' }
    const dues2 = simulateLoan(l, [], '2026-01-01').rows.slice(0, 3).map((r) => r.dueDate)
    expect(dues2).toEqual(['2026-01-31', '2026-02-28', '2026-03-31'])
  })
  it('zero-interest loans amortise linearly', () => {
    const l: Loan = { ...loan, interest_rate: 0, emi_amount: 10000, original_amount: 40000, outstanding_principal: 40000, tenure_months: 4 }
    const res = simulateLoan(l, [], '2026-01-15')
    expect(res.rows.map((r) => r.principal)).toEqual([10000, 10000, 10000, 10000])
    expect(res.completionDate).toBe('2026-05-05')
  })
  it('ignores payments pointing at a due date that is not in the schedule', () => {
    const res = simulateLoan(loan, [emi('2026-02-17', 8884.88)], '2026-02-20')
    expect(res.orphanPayments).toHaveLength(1)
    expect(res.currentPrincipal).toBe(100000)
  })
  it('gives the position at the end of a past month', () => {
    const pays = [emi('2026-02-05', 8884.88), emi('2026-03-05', 8884.88), emi('2026-04-05', 8884.88)]
    const feb = loanAsOf(loan, pays, '2026-02-28')!
    const apr = loanAsOf(loan, pays, '2026-04-30')!
    expect(feb.principal).toBeCloseTo(92115.12, 2)
    expect(apr.principal).toBeLessThan(feb.principal)
    expect(loanAsOf(loan, pays, '2025-12-31')).toBeNull()
  })
})
