import { useMemo, useState } from 'react'
import { Globe, Lock, Pencil, Plus, Trash2, Check } from 'lucide-react'
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useAuth } from '../../auth/AuthContext'
import { loanFields } from '../../data/finance'
import type { Field } from '../../data/modules'
import type { RecordRow, Values } from '../../data/types'
import { money, todayIso } from '../../lib/analytics'
import { dateLabel, EPS, monthLabel, round2 } from '../../lib/dates'
import { simulateLoan, toLoan, toPayment, type LoanResult, type ScheduleRow } from '../../lib/loans'
import type { FinanceHooks } from '../../lib/useFinanceData'
import { PALETTE } from '../../components/charts'
import { BackButton, Kpi, Notice, Progress, StatusPill, useRecordDialogs } from '../../components/finance-ui'
import { Button, Card, EmptyState, useToast } from '../../components/ui'

export const TRACKING_NOTICE = (
  <Notice>Month-wise tracking needs one more database step: run <code>supabase/migrations/0006_finance_tracking.sql</code> in the Supabase SQL editor, then reload. Everything else keeps working meanwhile.</Notice>
)

export function LoansTab({ fx }: { fx: FinanceHooks }) {
  const { session } = useAuth()
  const me = session!.user.id
  const today = todayIso()
  const [selected, setSelected] = useState<string | null>(null)

  const results = useMemo(() => new Map(fx.loans.rows.map((l) => [
    l.id, simulateLoan(toLoan(l), fx.loanPayments.rows.filter((p) => p.loan_id === l.id).map(toPayment), today),
  ])), [fx.loans.rows, fx.loanPayments.rows, today])

  const loanDialogs = useRecordDialogs({ singular: 'loan', fields: loanFields, hook: fx.loans, me, validate: (v) => {
    if (Number(v.outstanding_principal) > Number(v.original_amount)) throw new Error('Outstanding principal can’t be more than the original loan amount.')
    if (String(v.emi_start_date) < String(v.disbursement_date ?? '')) throw new Error('The first EMI can’t be before the disbursement date.')
  } })

  if (fx.trackingUnavailable) return TRACKING_NOTICE
  const sel = fx.loans.rows.find((l) => l.id === selected)
  if (sel) return <LoanDetail fx={fx} loan={sel} res={results.get(sel.id)!} back={() => setSelected(null)} dialogs={loanDialogs} />

  const active = fx.loans.rows.filter((l) => l.status !== 'closed')
  const totalOwed = active.reduce((s, l) => s + results.get(l.id)!.currentPrincipal, 0)
  const overdue = active.reduce((s, l) => s + results.get(l.id)!.overdue.amount, 0)
  const monthKey = today.slice(0, 7)
  const dueThisMonth = active.flatMap((l) => results.get(l.id)!.rows.filter((r) => r.dueDate.startsWith(monthKey)))
  const dueLeft = round2(dueThisMonth.reduce((s, r) => s + Math.max(0, r.emiDue - r.paid), 0))
  const nextDues = active.map((l) => ({ l, n: results.get(l.id)!.nextDue })).filter((x) => x.n).sort((a, b) => a.n!.dueDate.localeCompare(b.n!.dueDate))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-stone-500">Every EMI is split into interest and principal using your loan’s rate. Record payments as you make them and everything updates.</p>
        <Button onClick={() => loanDialogs.openNew()}><Plus className="h-4 w-4" /> Add loan</Button>
      </div>
      {fx.loans.rows.length === 0 ? (
        <EmptyState title="No loans yet" hint="Add your car loan, home loan or any EMI loan to track each month’s payment, interest, principal and the date you’ll be debt-free." action={<Button onClick={() => loanDialogs.openNew()}><Plus className="h-4 w-4" /> Add your first loan</Button>} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Principal outstanding" value={money(totalOwed)} sub={`${active.length} active loan${active.length === 1 ? '' : 's'}`} />
            <Kpi label="EMIs left this month" value={money(dueLeft)} sub={dueThisMonth.length ? `${dueThisMonth.length} due in ${monthLabel(monthKey)}` : 'nothing due'} />
            <Kpi label="Overdue" value={money(overdue)} tone={overdue > 0 ? 'bad' : 'good'} sub={overdue > 0 ? 'pay as soon as you can' : 'all up to date'} />
            <Kpi label="Next EMI" value={nextDues[0] ? dateLabel(nextDues[0].n!.dueDate) : '—'} sub={nextDues[0] ? `${nextDues[0].l.name} · ${money(nextDues[0].n!.emiDue)}` : undefined} />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {fx.loans.rows.map((l) => {
              const r = results.get(l.id)!
              return (
                <button key={l.id} onClick={() => setSelected(l.id)} aria-label={`Open ${l.name}`}
                  className="min-w-0 rounded-xl border border-stone-200 bg-white p-4 text-left shadow-sm transition hover:border-rose-300">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><h3 className="truncate font-semibold">{String(l.name)}</h3>
                      <p className="flex items-center gap-1 text-xs text-stone-500">{l.visibility === 'shared' ? <Globe className="h-3 w-3 text-rose-500" /> : <Lock className="h-3 w-3" />}{String(l.lender || 'Loan')}</p></div>
                    <StatusPill status={r.overdue.count > 0 ? 'overdue' : String(l.status)} />
                  </div>
                  <p className="mt-2 text-2xl font-bold tabular-nums">{money(r.currentPrincipal)} <span className="text-xs font-normal text-stone-500">principal left</span></p>
                  <div className="mt-2"><Progress pct={r.repaidPct} label={`${l.name} repaid`} tone="emerald" /></div>
                  <p className="mt-1 text-xs text-stone-500">{r.repaidPct.toFixed(1)}% of {money(Number(l.original_amount))} repaid · EMI {money(Number(l.emi_amount))}</p>
                  {r.nextDue && <p className="mt-1 text-xs text-stone-500">Next: {dateLabel(r.nextDue.dueDate)} · <StatusPill status={r.nextDue.status} /></p>}
                </button>
              )
            })}
          </div>
        </>
      )}
      {loanDialogs.dialogs}
    </div>
  )
}

function LoanDetail({ fx, loan, res, back, dialogs }: { fx: FinanceHooks; loan: RecordRow; res: LoanResult; back: () => void; dialogs: ReturnType<typeof useRecordDialogs> }) {
  const { session, nameOf } = useAuth()
  const me = session!.user.id
  const toast = useToast()
  const today = todayIso()
  const l = toLoan(loan)
  const payments = fx.loanPayments.rows.filter((p) => p.loan_id === loan.id).sort((a, b) => String(b.paid_on).localeCompare(String(a.paid_on)))
  const [busyDue, setBusyDue] = useState<string | null>(null)

  const remainingOf = (due: string, excluding?: RecordRow | null) => {
    const row = res.rows.find((x) => x.dueDate === due)
    if (!row) return 0
    const own = excluding && excluding.kind === 'emi' && excluding.for_due_date === due ? Number(excluding.amount) : 0
    return round2(Math.max(0, row.emiDue - (row.paid - own)))
  }
  const dueOptions = (editing: RecordRow | null) => {
    const rows = res.rows.filter((r) => r.status !== 'paid' || (editing && r.dueDate === editing.for_due_date))
    const firstPending = rows.filter((r) => r.status === 'pending')
    const allowed = rows.filter((r) => r.status !== 'pending' || firstPending.slice(0, 2).includes(r))
    const values = allowed.map((r) => r.dueDate)
    if (editing?.for_due_date && !values.includes(String(editing.for_due_date))) values.push(String(editing.for_due_date))
    const labels = Object.fromEntries(res.rows.map((r) => [r.dueDate, `${dateLabel(r.dueDate)} · EMI #${r.number} · ${money(r.emiDue)} · ${r.status === 'paid' ? 'paid' : `${money(remainingOf(r.dueDate, editing))} left`}`]))
    return { values, labels }
  }
  const emiFields = (editing: RecordRow | null): Field[] => {
    const { values, labels } = dueOptions(editing)
    return [
      { name: 'for_due_date', label: 'EMI being paid', type: 'select', options: values, optionLabels: labels, required: true, default: values[0] ?? '' },
      { name: 'amount', label: 'Amount paid', type: 'number', min: 0.01, required: true, default: values[0] ? remainingOf(values[0]) : '', syncFrom: { field: 'for_due_date', fn: (d) => remainingOf(String(d)) }, help: 'A smaller amount is recorded as a partial payment.' },
      { name: 'paid_on', label: 'Payment date', type: 'date', required: true, default: today },
      { name: 'note', label: 'Note', type: 'text', default: '' },
    ]
  }
  const prepayFields: Field[] = [
    { name: 'amount', label: 'Extra principal repaid', type: 'number', min: 0.01, required: true, help: 'Money paid on top of your EMIs. It reduces principal directly and lowers future interest.' },
    { name: 'paid_on', label: 'Payment date', type: 'date', required: true, default: today },
    { name: 'note', label: 'Note', type: 'text', default: '' },
  ]

  const common = (editing: RecordRow | null, v: Values) => {
    if (String(v.paid_on) > today) throw new Error('A payment can’t be dated in the future.')
    if (String(v.paid_on) <= l.balance_as_of) throw new Error(`Tracking for this loan starts after ${dateLabel(l.balance_as_of)}. Earlier payments are already reflected in the outstanding principal.`)
    const dup = payments.find((p) => p.id !== editing?.id && p.kind === v.kind && p.paid_on === v.paid_on && Number(p.amount) === Number(v.amount) && (p.for_due_date ?? null) === (v.for_due_date ?? null))
    if (dup) throw new Error('This exact payment is already recorded.')
  }
  const emiDialogs = useRecordDialogs({
    singular: 'EMI payment', fields: emiFields, hook: fx.loanPayments, me, child: true, fixed: { loan_id: loan.id },
    transform: (v) => ({ ...v, kind: 'emi' }),
    validate: (v, editing) => {
      common(editing, v)
      const rem = remainingOf(String(v.for_due_date), editing)
      if (rem <= EPS) throw new Error('That EMI is already fully paid. Record any extra money as a prepayment instead.')
      if (Number(v.amount) > rem + EPS) throw new Error(`That EMI only has ${money(rem)} left to pay. Record the extra as a prepayment.`)
    },
  })
  const prepayDialogs = useRecordDialogs({
    singular: 'prepayment', fields: prepayFields, hook: fx.loanPayments, me, child: true, fixed: { loan_id: loan.id },
    transform: (v) => ({ ...v, kind: 'prepayment', for_due_date: null }),
    validate: (v, editing) => {
      common(editing, v)
      const room = res.currentPrincipal + (editing ? Number(editing.amount) : 0)
      if (Number(v.amount) > room + EPS) throw new Error(`That is more than the ${money(room)} principal outstanding.`)
    },
  })

  async function markPaid(row: ScheduleRow, amount: number) {
    if (busyDue) return
    setBusyDue(row.dueDate)
    try {
      if (amount <= EPS) throw new Error('That EMI is already fully paid.')
      await fx.loanPayments.create({ loan_id: loan.id, kind: 'emi', for_due_date: row.dueDate, amount, paid_on: today, note: '' })
      toast('ok', `EMI of ${dateLabel(row.dueDate)} marked paid`)
    } catch (e) { toast('err', (e as Error).message) } finally { setBusyDue(null) }
  }

  const chart = res.rows.slice(0, 120).map((r) => ({ name: monthLabel(r.dueDate), Principal: r.principal, Interest: r.interest, 'Remaining principal': r.remainingPrincipal }))
  const owner = loan.owner_id === me ? 'You' : nameOf(String(loan.owner_id))
  const emiTotal = l.tenure_months
  return (
    <div className="space-y-4">
      <BackButton onClick={back}>All loans</BackButton>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-xl font-bold">{String(loan.name)} <StatusPill status={res.overdue.count > 0 ? 'overdue' : String(loan.status)} /></h2>
          <p className="flex items-center gap-1 text-sm text-stone-500">{loan.visibility === 'shared' ? <Globe className="h-3.5 w-3.5 text-rose-500" /> : <Lock className="h-3.5 w-3.5" />}{String(loan.lender || 'Loan')} · {owner} · {Number(loan.interest_rate)}% p.a. · {emiTotal} months · EMI on the {Number(loan.emi_due_day)}th</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => emiDialogs.openNew()} disabled={res.rows.every((r) => r.status === 'paid')}><Check className="h-4 w-4" /> Record EMI payment</Button>
          <Button variant="soft" onClick={() => prepayDialogs.openNew()} disabled={res.currentPrincipal <= EPS}><Plus className="h-4 w-4" /> Prepay principal</Button>
          <Button variant="soft" aria-label="Edit loan" className="!min-h-11 !px-4" onClick={() => dialogs.openEdit(loan)}><Pencil className="h-5 w-5" /> Edit</Button>
          {loan.owner_id === me && <Button variant="danger" aria-label="Delete loan" className="!min-h-11 !px-4" onClick={() => dialogs.askDelete(loan)}><Trash2 className="h-5 w-5" /> Delete</Button>}
        </div>
      </header>

      {res.overdue.count > 0 && <Notice tone="bad">{res.overdue.count} EMI{res.overdue.count > 1 ? 's are' : ' is'} overdue — {money(res.overdue.amount)} unpaid. {res.arrears > 0 && <>Unpaid interest of {money(res.arrears)} is added to what you owe.</>}</Notice>}
      {!res.emiCoversInterest && <Notice>This EMI is lower than the monthly interest, so the loan never reduces. Check the EMI and interest rate.</Notice>}
      {res.orphanPayments.length > 0 && <Notice>{res.orphanPayments.length} payment(s) refer to an EMI date that isn’t in the schedule and are ignored. Edit them to pick a valid EMI.</Notice>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="loan-kpis">
        <Kpi label="Original loan" value={money(l.original_amount)} sub={l.original_amount > 0 ? `since ${dateLabel(loan.disbursement_date ? String(loan.disbursement_date) : l.emi_start_date)}` : undefined} />
        <Kpi label="Principal repaid" value={money(res.principalRepaid)} tone="good" sub={`${res.repaidPct.toFixed(1)}% of the loan`} />
        <Kpi label="Principal outstanding" value={money(res.currentPrincipal)} sub={res.arrears > 0 ? `+ ${money(res.arrears)} unpaid interest` : undefined} />
        <Kpi label="Interest paid" value={money(res.interestPaid)} sub="since tracking began" />
        <Kpi label="Monthly EMI" value={money(l.emi_amount)} />
        <Kpi label="EMIs paid" value={String(res.emisPaid)} sub={`of ${emiTotal} in the original term`} />
        <Kpi label="EMIs remaining" value={String(res.emisRemaining)} sub={res.nextDue ? `next ${dateLabel(res.nextDue.dueDate)}` : 'none'} />
        <Kpi label="Estimated completion" value={res.completionDate ? monthLabel(res.completionDate) : '—'} sub={res.completionDate ? 'at the current schedule' : 'not reachable with this EMI'} />
      </div>
      <Card title="Repayment progress"><Progress pct={res.repaidPct} label="Loan repaid" tone="emerald" /><p className="mt-1 text-sm text-stone-500">{money(res.principalRepaid)} repaid · {money(res.currentPrincipal)} to go</p></Card>

      <Card title="Principal vs interest, month by month">
        <div className="h-64"><ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chart}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={10} interval="preserveStartEnd" /><YAxis yAxisId="l" fontSize={11} width={55} /><YAxis yAxisId="r" orientation="right" fontSize={11} width={55} />
            <Tooltip formatter={(v) => money(Number(v))} /><Legend />
            <Bar yAxisId="l" isAnimationActive={false} dataKey="Principal" stackId="a" fill={PALETTE[1]} /><Bar yAxisId="l" isAnimationActive={false} dataKey="Interest" stackId="a" fill={PALETTE[0]} />
            <Line yAxisId="r" isAnimationActive={false} type="monotone" dataKey="Remaining principal" stroke={PALETTE[2]} strokeWidth={2} dot={false} />
          </ComposedChart>
        </ResponsiveContainer></div>
        <p className="mt-1 text-xs text-stone-500">Bars after today are a projection that assumes each EMI is paid in full on time.</p>
      </Card>

      <Card title="EMI schedule">
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="w-full min-w-[820px] text-sm" data-testid="emi-schedule">
            <thead><tr className="border-b border-stone-200 text-left text-xs uppercase tracking-wide text-stone-500">
              <th className="py-2 pr-2">#</th><th className="pr-2">Due date</th><th className="pr-2 text-right">EMI due</th><th className="pr-2">Paid on</th><th className="pr-2 text-right">Paid</th>
              <th className="pr-2 text-right">Principal</th><th className="pr-2 text-right">Interest</th><th className="pr-2 text-right">Remaining principal</th><th className="pr-2">Status</th><th />
            </tr></thead>
            <tbody>
              {res.rows.map((r) => {
                const left = round2(Math.max(0, r.emiDue - r.paid))
                const quiet = r.projected ? 'text-stone-400' : ''
                return (
                  <tr key={r.dueDate} className="border-b border-stone-100 align-middle">
                    <td className="py-2 pr-2">{r.number}</td>
                    <td className="pr-2 whitespace-nowrap">{dateLabel(r.dueDate)}</td>
                    <td className="pr-2 text-right tabular-nums">{money(r.emiDue)}</td>
                    <td className="pr-2 whitespace-nowrap">{r.paidOn.length ? r.paidOn.map(dateLabel).join(', ') : '—'}</td>
                    <td className="pr-2 text-right tabular-nums">{r.paid > 0 ? money(r.paid) : '—'}</td>
                    <td className={`pr-2 text-right tabular-nums ${quiet}`}>{money(r.principal)}</td>
                    <td className={`pr-2 text-right tabular-nums ${quiet}`}>{money(r.interest)}</td>
                    <td className={`pr-2 text-right tabular-nums ${quiet}`}>{money(r.remainingPrincipal)}</td>
                    <td className="pr-2"><StatusPill status={r.status} />{r.prepaid > 0 && <span className="ml-1 text-xs text-stone-500">+{money(r.prepaid)} prepaid</span>}</td>
                    <td className="whitespace-nowrap text-right">
                      {left > EPS && r.dueDate <= addDaysIso(today, 35) && (
                        <>
                          <Button variant="soft" className="!min-h-9 !px-2 !py-1 text-xs" disabled={busyDue === r.dueDate} aria-label={`Mark EMI ${r.number} paid`} onClick={() => markPaid(r, left)}>Mark paid</Button>
                          <Button variant="ghost" className="!min-h-9 !px-2 !py-1 text-xs" aria-label={`Part-pay EMI ${r.number}`} onClick={() => emiDialogs.openNew({ for_due_date: r.dueDate, amount: left })}>Part-pay</Button>
                        </>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Payment history">
        {payments.length === 0 ? <p className="py-4 text-center text-sm text-stone-400">No payments recorded yet.</p> : (
          <ul className="divide-y divide-stone-100" data-testid="payment-history">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <span className="w-28 shrink-0 text-stone-500">{dateLabel(String(p.paid_on))}</span>
                <span className="min-w-[9rem] flex-1">{p.kind === 'emi' ? `EMI for ${dateLabel(String(p.for_due_date))}` : 'Prepayment (extra principal)'}{p.note ? <span className="text-stone-400"> · {String(p.note)}</span> : null}</span>
                <span className="font-semibold tabular-nums">{money(Number(p.amount))}</span>
                <span className="text-xs text-stone-400">{p.owner_id === me ? 'You' : nameOf(String(p.owner_id))}</span>
                <Button variant="ghost" className="!min-h-11 !min-w-11 !p-3" aria-label="Edit payment" onClick={() => (p.kind === 'emi' ? emiDialogs : prepayDialogs).openEdit(p)}><Pencil className="h-4 w-4" /></Button>
                {(p.owner_id === me || loan.owner_id === me) && <Button variant="ghost" className="!min-h-11 !min-w-11 !p-3 hover:!text-red-600" aria-label="Delete payment" onClick={() => (p.kind === 'emi' ? emiDialogs : prepayDialogs).askDelete(p)}><Trash2 className="h-4 w-4" /></Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-xs text-stone-500">How it’s calculated: monthly interest = outstanding principal × annual rate ÷ 12. Each payment first clears interest, the rest reduces principal. Unpaid interest stays owed. A prepayment reduces principal immediately, and interest for the month it falls in is reduced for the days after it. Figures before “tracking began” aren’t known, so interest paid counts payments you recorded.</p>
      {emiDialogs.dialogs}{prepayDialogs.dialogs}{dialogs.dialogs}
    </div>
  )
}

function addDaysIso(iso: string, n: number) { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
