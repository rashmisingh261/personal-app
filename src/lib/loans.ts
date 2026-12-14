import type { RecordRow } from '../data/types'
import { addDays, addMonthsOnDay, daysBetween, EPS, round2 } from './dates'

/**
 * Loan engine: reducing-balance amortisation derived from the loan terms and the payments actually recorded.
 * Nothing here is stored — editing or deleting a payment simply changes the inputs and everything recalculates.
 *
 * Conventions (documented in the UI):
 *  - monthly interest = outstanding principal × annual rate / 12
 *  - an EMI payment first clears accrued interest, the rest reduces principal
 *  - a part-payment leaves the unpaid interest as "arrears" which keeps being owed (and is cleared first next time)
 *  - a prepayment reduces principal directly; interest for the period it falls in is reduced pro-rata by the days remaining
 *  - the last EMI is smaller if the balance is lower than a full EMI
 */
export interface Loan {
  original_amount: number; interest_rate: number; tenure_months: number; emi_amount: number
  emi_start_date: string; emi_due_day: number; outstanding_principal: number; balance_as_of: string
}
export interface LoanPayment { id: string; kind: 'emi' | 'prepayment'; paid_on: string; amount: number; for_due_date: string | null }
export type EmiStatus = 'paid' | 'partial' | 'overdue' | 'pending'

export interface ScheduleRow {
  number: number            // EMI number in the original schedule (1-based)
  dueDate: string
  emiDue: number            // amount due for this EMI (smaller for the last one)
  paid: number              // recorded EMI payments for this due date
  paidOn: string[]          // dates of those payments
  interest: number          // interest component (actual if paid; projected otherwise)
  principal: number         // principal component
  interestAccrued: number   // interest that accrued in this period
  prepaid: number           // prepayments made in this period
  remainingPrincipal: number// principal outstanding after this EMI
  arrears: number           // unpaid interest still owed after this EMI
  status: EmiStatus
  projected: boolean        // due in the future with nothing paid: figures assume a full on-time payment
  overpaid: number          // paid more than what was due (treated as principal; record extra as prepayment instead)
}
export interface LoanResult {
  rows: ScheduleRow[]
  currentPrincipal: number
  arrears: number
  /** principal + unpaid interest: what you would owe to clear the loan today (excluding future interest) */
  totalOwed: number
  principalRepaid: number
  repaidPct: number
  interestPaid: number
  totalPaid: number
  emisPaid: number          // includes EMIs paid before tracking began
  emisRemaining: number
  nextDue: ScheduleRow | null
  overdue: { count: number; amount: number }
  completionDate: string | null
  emiCoversInterest: boolean
  /** payments that point at a due date not in the schedule (ignored in the maths) */
  orphanPayments: LoanPayment[]
}

export const toLoan = (r: RecordRow): Loan => ({
  original_amount: Number(r.original_amount), interest_rate: Number(r.interest_rate), tenure_months: Number(r.tenure_months),
  emi_amount: Number(r.emi_amount), emi_start_date: String(r.emi_start_date), emi_due_day: Number(r.emi_due_day),
  outstanding_principal: Number(r.outstanding_principal), balance_as_of: String(r.balance_as_of),
})
export const toPayment = (r: RecordRow): LoanPayment => ({
  id: r.id, kind: r.kind as 'emi' | 'prepayment', paid_on: String(r.paid_on), amount: Number(r.amount), for_due_date: r.for_due_date ? String(r.for_due_date) : null,
})

export const dueDateOf = (loan: Pick<Loan, 'emi_start_date' | 'emi_due_day'>, k: number) =>
  k === 0 ? loan.emi_start_date : addMonthsOnDay(loan.emi_start_date, k, loan.emi_due_day)

const MAX_PERIODS = 1200

export function simulateLoan(loan: Loan, allPayments: LoanPayment[], today: string): LoanResult {
  const r = loan.interest_rate / 100 / 12
  const due = (k: number) => dueDateOf(loan, k)
  const prevDue = (k: number) => (k > 0 ? due(k - 1) : addMonthsOnDay(loan.emi_start_date, -1, loan.emi_due_day))

  // EMIs falling on/before the balance date were paid before tracking began
  let k0 = 0
  while (due(k0) <= loan.balance_as_of && k0 < MAX_PERIODS) k0++

  const prepays = allPayments.filter((p) => p.kind === 'prepayment' && p.paid_on > loan.balance_as_of)
  const emiPays = allPayments.filter((p) => p.kind === 'emi')

  const validDues = new Set<string>()
  let P = loan.outstanding_principal
  let A = 0
  const rows: ScheduleRow[] = []
  let snap: { P: number; A: number; lastDue: string } | null = null
  let k = k0
  for (; k < k0 + MAX_PERIODS; k++) {
    const dueDate = due(k)
    if (!snap && dueDate > today) snap = { P, A, lastDue: k > k0 ? due(k - 1) : loan.balance_as_of }
    const lower = k === k0 ? (prevDue(k) > loan.balance_as_of ? prevDue(k) : loan.balance_as_of) : prevDue(k)
    const inPeriod = prepays.filter((p) => p.paid_on > lower && p.paid_on <= dueDate)
    const prepaySum = round2(inPeriod.reduce((s, p) => s + p.amount, 0))
    const span = Math.max(1, daysBetween(prevDue(k), dueDate))
    const weighted = inPeriod.reduce((s, p) => s + p.amount * Math.min(1, Math.max(0, daysBetween(p.paid_on, dueDate) / span)), 0)
    const interestAccrued = round2(Math.max(0, P - weighted) * r)

    const Pafter = Math.max(0, P - prepaySum)
    const owedBeforeEmi = round2(Pafter + A + interestAccrued)
    const here = emiPays.filter((p) => p.for_due_date === dueDate)
    const paid = round2(here.reduce((s, p) => s + p.amount, 0))
    validDues.add(dueDate)
    if (owedBeforeEmi <= EPS && paid <= EPS && prepaySum <= EPS) break // loan fully cleared earlier

    const emiDue = round2(Math.min(loan.emi_amount, owedBeforeEmi))
    const future = dueDate > today
    const projected = future && paid <= EPS
    const effPaid = projected ? emiDue : paid
    const arrearsBefore = round2(A + interestAccrued)
    const interestPaid = round2(Math.min(effPaid, arrearsBefore))
    const principalPaid = round2(Math.min(effPaid - interestPaid, Pafter))
    const overpaid = round2(Math.max(0, effPaid - interestPaid - principalPaid))
    A = round2(arrearsBefore - interestPaid)
    P = round2(Pafter - principalPaid)

    let status: EmiStatus
    if (paid >= emiDue - EPS && emiDue > EPS) status = 'paid'
    else if (emiDue <= EPS) status = 'paid'
    else if (paid > EPS) status = 'partial'
    else if (dueDate < today) status = 'overdue'
    else status = 'pending'

    rows.push({
      number: k + 1, dueDate, emiDue, paid, paidOn: here.map((p) => p.paid_on).sort(), interest: interestPaid, principal: principalPaid,
      interestAccrued, prepaid: prepaySum, remainingPrincipal: P, arrears: A, status, projected, overpaid,
    })
    if (P <= EPS && A <= EPS) break
  }
  if (!snap) snap = { P, A, lastDue: rows.length ? rows[rows.length - 1].dueDate : loan.balance_as_of }

  // prepayments made after the last processed due date reduce the principal immediately
  const pending = round2(prepays.filter((p) => p.paid_on > snap!.lastDue && p.paid_on <= today).reduce((s, p) => s + p.amount, 0))
  const currentPrincipal = round2(Math.max(0, snap.P - pending))
  const arrears = round2(snap.A)

  const orphanPayments = emiPays.filter((p) => p.for_due_date && p.for_due_date > loan.balance_as_of && !validDues.has(p.for_due_date))
  const tracked = rows.filter((x) => !x.projected)
  const finished = P <= EPS && A <= EPS
  const unpaid = rows.filter((x) => x.status !== 'paid')
  const lateRows = rows.filter((x) => (x.status === 'overdue' || x.status === 'partial') && x.dueDate < today)
  const payments = allPayments.filter((p) => p.paid_on > loan.balance_as_of && p.paid_on <= today)

  return {
    rows, currentPrincipal, arrears, totalOwed: round2(currentPrincipal + arrears),
    principalRepaid: round2(Math.max(0, loan.original_amount - currentPrincipal)),
    repaidPct: loan.original_amount > 0 ? Math.min(100, ((loan.original_amount - currentPrincipal) / loan.original_amount) * 100) : 0,
    interestPaid: round2(tracked.reduce((s, x) => s + x.interest, 0)),
    totalPaid: round2(payments.reduce((s, p) => s + p.amount, 0)),
    emisPaid: k0 + rows.filter((x) => x.status === 'paid' && !x.projected && x.emiDue > EPS).length,
    emisRemaining: unpaid.length,
    nextDue: unpaid[0] ?? null,
    overdue: { count: lateRows.length, amount: round2(lateRows.reduce((s, x) => s + (x.emiDue - x.paid), 0)) },
    completionDate: finished && rows.length ? rows[rows.length - 1].dueDate : currentPrincipal <= EPS && arrears <= EPS ? today : null,
    emiCoversInterest: loan.emi_amount > round2(Math.max(0, currentPrincipal) * r) + EPS || currentPrincipal <= EPS,
    orphanPayments,
  }
}

/** Loan position at the end of a past day (payments after that day are ignored). Null if before tracking started. */
export function loanAsOf(loan: Loan, payments: LoanPayment[], asOf: string) {
  if (asOf < loan.balance_as_of) return null
  const res = simulateLoan(loan, payments.filter((p) => p.paid_on <= asOf), asOf)
  return { principal: res.currentPrincipal, arrears: res.arrears, owed: res.totalOwed }
}

/** Due dates a payment can be recorded against (tracked schedule, earliest first) with what is still unpaid on each. */
export function payableDues(res: LoanResult) {
  return res.rows.filter((x) => !x.projected || x.status !== 'paid').map((x) => ({ dueDate: x.dueDate, number: x.number, remaining: round2(Math.max(0, x.emiDue - x.paid)), status: x.status }))
}
export { addDays }
