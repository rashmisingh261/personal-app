import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useAuth } from '../../auth/AuthContext'
import { money, todayIso, type Scope } from '../../lib/analytics'
import { addMonths, firstOfMonth, monthLabel } from '../../lib/dates'
import { compareRows, goalProgressAt, monthlySummary, yearSeries, yearTotals, type MonthSummary } from '../../lib/monthly'
import type { FinanceHooks } from '../../lib/useFinanceData'
import { AllocationCard, PALETTE } from '../../components/charts'
import { Kpi, Notice } from '../../components/finance-ui'
import { Button, Card, ErrorState, inputCls, Spinner } from '../../components/ui'
import { TRACKING_NOTICE } from './LoansTab'

type MScope = Extract<Scope, 'all' | 'mine' | 'shared'>

export function MonthlyTab({ fx }: { fx: FinanceHooks }) {
  const { session } = useAuth()
  const me = session!.user.id
  const today = todayIso()
  const [month, setMonth] = useState(firstOfMonth(today))
  const [scope, setScope] = useState<MScope>('all')
  const [cmp, setCmp] = useState<'prev' | 'year'>('prev')

  const data = useMemo(() => {
    const s = fx.scoped(scope, me)
    return { transactions: s.transactions, accounts: s.accounts, liabilities: s.liabilities, fin: s.fin }
  }, [fx, scope, me])
  const cur = useMemo(() => monthlySummary(data, month, today), [data, month, today])
  const other = useMemo(() => monthlySummary(data, cmp === 'prev' ? addMonths(month, -1) : addMonths(month, -12), today), [data, month, today, cmp])
  const year = Number(month.slice(0, 4))
  const series = useMemo(() => yearSeries(data, year, today), [data, year, today])
  const totals = useMemo(() => yearTotals(series), [series])
  const goals = useMemo(() => goalProgressAt(data.fin, month, today), [data.fin, month, today])

  if (fx.loading) return <Spinner />
  if (fx.error) return <ErrorState message={fx.error} onRetry={fx.reload} />
  const isFuture = month > firstOfMonth(today)
  const chart = series.filter((m) => m.month <= firstOfMonth(today)).map((m) => ({
    name: monthLabel(m.month).slice(0, 3), Income: m.totals.income, Spending: m.totals.expenses, Loans: m.totals.loanRepayments,
    Savings: m.totals.savings + m.totals.investments, Liabilities: m.totals.liabilitiesEnd, 'Card bills': m.cards.billed,
    'Loan principal': m.loans.principalEnd,
  }))
  const c = cur.totals
  const cmpLabel = cmp === 'prev' ? monthLabel(addMonths(month, -1)) : monthLabel(addMonths(month, -12))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button variant="ghost" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
          <input aria-label="Month" type="month" className={`${inputCls} !w-auto`} value={month.slice(0, 7)} max={firstOfMonth(today).slice(0, 7)}
            onChange={(e) => e.target.value && setMonth(`${e.target.value}-01`)} />
          <Button variant="ghost" aria-label="Next month" disabled={month >= firstOfMonth(today)} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <select aria-label="Monthly scope" className={`${inputCls} !w-auto`} value={scope} onChange={(e) => setScope(e.target.value as MScope)}>
          <option value="all">Everything I can see</option><option value="mine">Mine only</option><option value="shared">Shared only</option>
        </select>
      </div>
      {fx.trackingUnavailable && TRACKING_NOTICE}
      {isFuture && <Notice>This month hasn’t started yet.</Notice>}
      <h2 className="text-lg font-semibold">{monthLabel(month)}{cur.isCurrent ? ' (so far)' : ''}</h2>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="monthly-kpis">
        <Kpi label="Income" value={money(c.income)} tone="good" />
        <Kpi label="Spending" value={money(c.expenses)} sub={`${money(cur.expenses.bank)} bank · ${money(cur.expenses.card)} cards`} />
        <Kpi label="Loan repayments" value={money(c.loanRepayments)} sub={`${money(cur.loans.interest)} interest · ${money(cur.loans.principal + cur.loans.prepaid)} principal`} />
        <Kpi label="Saved & invested" value={money(c.savings + c.investments)} sub={`${money(c.savings)} goals · ${money(c.investments)} investments`} />
        <Kpi label="Cash left over" value={money(c.cashLeftOver)} tone={c.cashLeftOver >= 0 ? 'good' : 'bad'} sub="after bills, EMIs, savings" />
        <Kpi label="Liabilities (month end)" value={money(c.liabilitiesEnd)} sub={`loans ${money(cur.loans.owedEnd)} · cards ${money(cur.cards.outstandingEnd)}`} />
        <Kpi label="Card bills generated" value={money(cur.cards.billed)} sub={`${money(cur.cards.paid)} paid`} />
        {c.availableCash != null && <Kpi label="Cash available now" value={money(c.availableCash)} />}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Income" total={cur.income.total} items={cur.income.items} empty="No income recorded this month." />
        <Section title="Expenses" total={cur.expenses.total} items={cur.expenses.items} empty="No spending recorded this month." />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Liabilities">
          {cur.loans.items.length + cur.cards.items.length === 0 && cur.otherDebt == null ? <p className="py-4 text-center text-sm text-stone-400">No loans or cards yet.</p> : (
            <ul className="divide-y divide-stone-100 text-sm" data-testid="monthly-liabilities">
              {cur.loans.items.map((l) => (<li key={`l${l.name}`} className="flex justify-between gap-2 py-2"><span>{l.name} <span className="text-xs text-stone-400">EMI paid {money(l.paid)}</span></span><span className="tabular-nums">{l.principalEnd == null ? '—' : `${money(l.principalEnd)} left`}</span></li>))}
              {cur.cards.items.map((k) => (<li key={`c${k.name}`} className="flex justify-between gap-2 py-2"><span>{k.name} <span className="text-xs text-stone-400">billed {money(k.billed)} · paid {money(k.paid)}</span></span><span className="tabular-nums">{money(k.outstandingEnd)} owed</span></li>))}
              {cur.otherDebt != null && cur.otherDebt > 0 && <li className="flex justify-between gap-2 py-2"><span>Other debts</span><span className="tabular-nums">{money(cur.otherDebt)}</span></li>}
            </ul>
          )}
        </Card>
        <Section title="Savings & investments" total={c.savings + c.investments} items={[...cur.savings.items, ...cur.investments.items]} empty="No savings or investments this month." />
      </div>

      <Card title="Compare">
        <div className="mb-2 flex gap-2">
          <Button variant={cmp === 'prev' ? 'primary' : 'soft'} onClick={() => setCmp('prev')}>vs last month</Button>
          <Button variant={cmp === 'year' ? 'primary' : 'soft'} onClick={() => setCmp('year')}>vs same month last year</Button>
        </div>
        <div className="-mx-4 overflow-x-auto px-4"><table className="w-full min-w-[460px] text-sm" data-testid="monthly-compare">
          <thead><tr className="border-b border-stone-200 text-left text-xs uppercase tracking-wide text-stone-500"><th className="py-2">&nbsp;</th><th className="text-right">{monthLabel(month)}</th><th className="text-right">{cmpLabel}</th><th className="text-right">Change</th></tr></thead>
          <tbody>{compareRows(cur, other).map((r) => (
            <tr key={r.label} className="border-b border-stone-100"><td className="py-2">{r.label}</td><td className="text-right tabular-nums">{money(r.current)}</td><td className="text-right tabular-nums">{money(r.previous)}</td>
              <td className={`text-right tabular-nums ${r.delta === 0 ? 'text-stone-400' : ''}`}>{r.delta > 0 ? '+' : ''}{money(r.delta)}</td></tr>))}</tbody>
        </table></div>
      </Card>

      <h2 className="pt-2 text-lg font-semibold">{year} at a glance</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="year-totals">
        <Kpi label="Income" value={money(totals.income)} /><Kpi label="Spending" value={money(totals.expenses)} />
        <Kpi label="Saved & invested" value={money(totals.saveAndInvest)} /><Kpi label="Loan repayments" value={money(totals.loanRepayments)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Income vs spending"><Chart data={chart} bars={[['Income', PALETTE[1]], ['Spending', PALETTE[0]]]} /></Card>
        <Card title="Saved & invested each month"><Chart data={chart} bars={[['Savings', PALETTE[2]]]} /></Card>
        <Card title="Liabilities at month end"><Chart data={chart} bars={[['Liabilities', PALETTE[3]]]} line="Loan principal" /></Card>
        <Card title="Credit-card bills generated"><Chart data={chart} bars={[['Card bills', PALETTE[4]]]} /></Card>
      </div>
      <Card title={`Goal progress at end of ${monthLabel(month)}`}>
        {goals.length === 0 ? <p className="py-4 text-center text-sm text-stone-400">No savings goals yet.</p> : (
          <ul className="space-y-2 text-sm">{goals.map((g) => (<li key={g.name}><div className="flex justify-between"><span>{g.name}</span><span className="tabular-nums">{g.pct.toFixed(0)}%</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${g.pct}%` }} /></div></li>))}</ul>
        )}
      </Card>
      <p className="text-xs text-stone-500">Spending counts card purchases when you make them (not when the bill is paid) and never counts bill payments, EMIs, transfers or investments twice. “Cash left over” is cash-basis: income minus what actually left your accounts.</p>
    </div>
  )
}

function Section({ title, total, items, empty }: { title: string; total: number; items: MonthSummary['income']['items']; empty: string }) {
  return items.length === 0 ? <Card title={title}><p className="py-4 text-center text-sm text-stone-400">{empty}</p></Card> : <AllocationCard title={`${title} — ${money(total)}`} data={items} empty={empty} />
}

function Chart({ data, bars, line }: { data: Record<string, number | string>[]; bars: [string, string][]; line?: string }) {
  return (
    <div className="h-56"><ResponsiveContainer width="100%" height="100%">
      {line ? (
        <ComposedChart data={data}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={11} /><YAxis yAxisId="l" fontSize={11} width={55} /><Tooltip formatter={(v) => money(Number(v))} /><Legend />
          {bars.map(([k, col]) => <Bar key={k} yAxisId="l" isAnimationActive={false} dataKey={k} fill={col} />)}<Line yAxisId="l" isAnimationActive={false} type="monotone" dataKey={line} stroke={PALETTE[0]} strokeWidth={2} dot={false} /></ComposedChart>
      ) : (
        <BarChart data={data}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} width={55} /><Tooltip formatter={(v) => money(Number(v))} /><Legend />
          {bars.map(([k, col]) => <Bar key={k} isAnimationActive={false} dataKey={k} fill={col} />)}</BarChart>
      )}
    </ResponsiveContainer></div>
  )
}
