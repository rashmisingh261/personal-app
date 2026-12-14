import { useMemo, useState } from 'react'
import { Camera, ShieldCheck } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { RecordRow } from '../data/types'
import { useAuth } from '../auth/AuthContext'
import { inScope, money, num, str, todayIso, type Scope } from '../lib/analytics'
import { computeWealth, pct } from '../lib/wealth'
import { useRecords } from '../lib/useRecords'
import { AllocationCard, incomeExpenseByMonth, PALETTE } from '../components/charts'
import { Button, Card, EmptyState, ErrorState, inputCls, Spinner, useToast } from '../components/ui'

type WScope = Extract<Scope, 'all' | 'mine' | 'shared'>
const WSCOPES: { value: WScope; label: string }[] = [
  { value: 'all', label: 'Everything I can see' }, { value: 'mine', label: 'Mine only' }, { value: 'shared', label: 'Shared only' },
]

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${tone === 'good' ? 'text-emerald-500' : tone === 'bad' ? 'text-red-500' : ''}`}>{value}</p>
      {sub && <p className="text-xs text-stone-500">{sub}</p>}
    </div>
  )
}

export function WealthDashboard({ goTo }: { goTo: (tab: string) => void }) {
  const { session } = useAuth()
  const toast = useToast()
  const me = session!.user.id
  const [scope, setScope] = useState<WScope>('all')
  const acc = useRecords('accounts'), hold = useRecords('holdings'), liab = useRecords('liabilities'),
    tx = useRecords('transactions'), snaps = useRecords('net_worth_snapshots')
  const all = [acc, hold, liab, tx, snaps]
  const loading = all.some((a) => a.loading)
  const error = all.find((a) => a.error)?.error

  const w = useMemo(() => {
    const f = (rows: RecordRow[]) => rows.filter((r) => inScope(r, scope, me))
    return computeWealth(f(acc.rows), f(hold.rows), f(liab.rows), f(tx.rows))
  }, [acc.rows, hold.rows, liab.rows, tx.rows, scope, me])

  const history = useMemo(() => {
    const byDate = new Map<string, number>()
    for (const s of snaps.rows) {
      if (s.scope !== scope) continue
      if (s.owner_id !== me && s.visibility !== 'shared') continue
      byDate.set(str(s.snapshot_date), num(s.net_worth))
    }
    const pts = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ name: date, value }))
    return pts
  }, [snaps.rows, scope, me])

  const months = useMemo(() => incomeExpenseByMonth(tx.rows.filter((r) => inScope(r, scope, me))), [tx.rows, scope, me])
  const empty = acc.rows.length + hold.rows.length + liab.rows.length === 0
  const [saving, setSaving] = useState(false)

  async function recordSnapshot() {
    setSaving(true)
    try {
      const today = todayIso()
      const values = {
        snapshot_date: today, scope, total_assets: w.totalAssets, total_liabilities: w.totalLiabilities, net_worth: w.netWorth,
        visibility: scope === 'shared' ? 'shared' : 'private',
        breakdown: { cash: w.cash, invested: w.invested, groups: w.assetGroups, debt: w.debtAllocation },
      }
      const existing = snaps.rows.find((s) => s.owner_id === me && s.scope === scope && s.snapshot_date === today)
      if (existing) { const rest: Record<string, unknown> = { ...values }; delete rest.visibility; await snaps.update(existing.id, rest) }
      else await snaps.create(values)
      toast('ok', existing ? "Today's snapshot updated" : 'Net worth snapshot saved')
    } catch (e) { toast('err', (e as Error).message) } finally { setSaving(false) }
  }

  if (loading) return <Spinner />
  if (error) return <ErrorState message={error} onRetry={() => all.forEach((a) => void a.reload())} />

  const ef = w.emergencyMonths
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-stone-500">Every figure below is calculated from the records you enter — nothing is estimated or fetched.</p>
        <select aria-label="Wealth scope" className={`${inputCls} !w-auto`} value={scope} onChange={(e) => setScope(e.target.value as WScope)}>
          {WSCOPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>

      {empty ? (
        <EmptyState
          title="No wealth records yet"
          hint="Add your bank accounts, investments and loans to see net worth and allocation. Record each asset once, in exactly one place."
          action={<div className="flex flex-wrap justify-center gap-2"><Button onClick={() => goTo('accounts')}>Add an account</Button><Button variant="soft" onClick={() => goTo('holdings')}>Add an investment</Button><Button variant="soft" onClick={() => goTo('liabilities')}>Add a loan</Button></div>}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="wealth-kpis">
            <Kpi label="Net worth" value={money(w.netWorth)} tone={w.netWorth >= 0 ? 'good' : 'bad'} sub="assets − liabilities" />
            <Kpi label="Total assets" value={money(w.totalAssets)} sub={`${money(w.cash)} cash · ${money(w.invested)} invested`} />
            <Kpi label="Liabilities" value={money(w.totalLiabilities)} sub={w.monthlyDebtPayments ? `${money(w.monthlyDebtPayments)} / month in payments` : 'no EMIs recorded'} />
            <Kpi label="Investment gain" value={money(w.unrealisedGain)} tone={w.unrealisedGain >= 0 ? 'good' : 'bad'} sub={w.costBasis ? `${(pct(w.unrealisedGain, w.costBasis)).toFixed(1)}% on ${money(w.costBasis)} cost` : 'add buy prices to see this'} />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Emergency fund">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-1 h-6 w-6 shrink-0 text-emerald-500" />
                <div className="min-w-0 flex-1">
                  <p className="text-2xl font-bold tabular-nums">{money(w.emergencyFund)}</p>
                  {w.emergencyFund === 0 ? (
                    <p className="text-sm text-stone-500">No emergency-fund account yet. Add a “Cash &amp; savings” account of type Emergency fund.</p>
                  ) : ef == null ? (
                    <p className="text-sm text-stone-500">Add some expenses in Cash flow to see how many months this covers.</p>
                  ) : (
                    <>
                      <p className="text-sm text-stone-500">covers <strong>{ef.toFixed(1)} months</strong> of your average spending ({money(w.avgMonthlyExpense)}/month). Target: 6 months.</p>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-label="Emergency fund coverage" aria-valuenow={Math.min(100, (ef / 6) * 100)} aria-valuemin={0} aria-valuemax={100}>
                        <div className={`h-full rounded-full ${ef >= 6 ? 'bg-emerald-500' : ef >= 3 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${Math.min(100, (ef / 6) * 100)}%` }} />
                      </div>
                    </>
                  )}
                </div>
              </div>
            </Card>
            <Card title="Cash flow (last 3 months)">
              <p className="text-2xl font-bold tabular-nums">{w.savingsRate == null ? '—' : `${(w.savingsRate * 100).toFixed(0)}%`}</p>
              <p className="text-sm text-stone-500">{w.savingsRate == null ? 'Record income in Cash flow to see your savings rate.' : 'of income kept after spending. Transfers into savings and investments are not counted as spending.'}</p>
            </Card>
          </div>

          <Card title="Net worth over time">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Button onClick={recordSnapshot} disabled={saving}><Camera className="h-4 w-4" /> {saving ? 'Saving…' : 'Record today’s net worth'}</Button>
              <span className="text-xs text-stone-500">Snapshots are saved from the figures above for the selected scope. Record one regularly (e.g. monthly) to build history.</span>
            </div>
            {history.length < 2 ? (
              <p className="py-6 text-center text-sm text-stone-400">{history.length === 0 ? 'No snapshots yet for this scope.' : 'One snapshot saved. Record another on a different day to see the trend.'}</p>
            ) : (
              <div className="h-56"><ResponsiveContainer width="100%" height="100%">
                <LineChart data={history}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} width={60} tickFormatter={(v: number) => (Math.abs(v) >= 1e5 ? `${(v / 1e5).toFixed(1)}L` : String(v))} />
                  <Tooltip formatter={(v) => money(Number(v))} /><Line isAnimationActive={false} type="monotone" dataKey="value" name="Net worth" stroke={PALETTE[1]} strokeWidth={2} dot /></LineChart>
              </ResponsiveContainer></div>
            )}
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <AllocationCard title="Asset allocation" data={w.assetGroups} empty="No assets recorded" />
            <AllocationCard title="Investment allocation" data={w.investmentAllocation} empty="No investments recorded" />
            <AllocationCard title="Savings allocation" data={w.savingsAllocation} empty="No cash accounts recorded" />
            <AllocationCard title="Debt allocation" data={w.debtAllocation} empty="No loans or card balances — nice" />
          </div>

          {months.length > 0 && (
            <Card title="Income vs spending by month">
              <div className="h-56"><ResponsiveContainer width="100%" height="100%">
                <BarChart data={months}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} width={55} /><Tooltip formatter={(v) => money(Number(v))} /><Legend />
                  <Bar isAnimationActive={false} dataKey="income" fill={PALETTE[1]} radius={[4, 4, 0, 0]} /><Bar isAnimationActive={false} dataKey="expense" fill={PALETTE[0]} radius={[4, 4, 0, 0]} /></BarChart>
              </ResponsiveContainer></div>
            </Card>
          )}
          {w.unvested > 0 && <p className="text-sm text-stone-500">Unvested company equity worth about {money(w.unvested)} is tracked but <strong>not</strong> included in net worth.</p>}
        </>
      )}
    </div>
  )
}
