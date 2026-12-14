import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Globe } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useAuth } from '../auth/AuthContext'
import { moduleByKey } from '../data/modules'
import type { RecordRow, Table } from '../data/types'
import { checkinsOf, groupSum, inScope, money, num, SCOPES, str, streak, todayIso, type Scope } from '../lib/analytics'
import { MODULE_ROUTE } from '../lib/routes'
import { useRecords } from '../lib/useRecords'
import { computeWealth, isTransfer } from '../lib/wealth'
import { AllocationCard, BarCard, incomeExpenseByMonth, PALETTE, PieCard } from '../components/charts'
import { Card, ErrorState, inputCls, Spinner } from '../components/ui'

function Stat({ label, value, sub, to }: { label: string; value: string; sub?: string; to: string }) {
  return (
    <Link to={to} className="min-w-0 rounded-xl border border-stone-200 bg-white p-4 shadow-sm transition hover:border-rose-300">
      <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</p>
      <p className="mt-1 truncate text-2xl font-bold tabular-nums">{value}</p>
      {sub && <p className="text-xs text-stone-500">{sub}</p>}
    </Link>
  )
}

const FEED: [string, Table][] = [
  ['goals', 'goals'], ['finance', 'transactions'], ['health', 'health_logs'], ['habits', 'habits'], ['tasks', 'tasks'], ['travel', 'trips'],
  ['journal', 'journal_entries'], ['career', 'career_items'], ['hobbies', 'hobbies'], ['notes', 'notes'],
  ['accounts', 'accounts'], ['holdings', 'holdings'], ['liabilities', 'liabilities'],
]

export function Dashboard() {
  const { session, nameOf } = useAuth()
  const me = session!.user.id
  const [scope, setScope] = useState<Scope>('all')
  const goals = useRecords('goals'), tx = useRecords('transactions'), habits = useRecords('habits'), tasks = useRecords('tasks'),
    trips = useRecords('trips'), journal = useRecords('journal_entries'), accounts = useRecords('accounts'),
    holdings = useRecords('holdings'), liabilities = useRecords('liabilities'), career = useRecords('career_items'),
    hobbies = useRecords('hobbies'), notes = useRecords('notes'), health = useRecords('health_logs')
  const all = [goals, tx, habits, tasks, trips, journal, accounts, holdings, liabilities, career, hobbies, notes, health]
  const loading = all.some((a) => a.loading)
  const error = all.find((a) => a.error)?.error

  const d = useMemo(() => {
    const f = <T extends { owner_id: string; visibility: 'private' | 'shared' }>(rows: T[]) => rows.filter((r) => inScope(r as never, scope, me))
    const g = f(goals.rows), t = f(tx.rows), tk = f(tasks.rows), h = f(habits.rows), tr = f(trips.rows), j = f(journal.rows)
    const month = todayIso().slice(0, 7)
    const monthTx = t.filter((r) => str(r.occurred_on).startsWith(month) && !isTransfer(r))
    const income = monthTx.filter((r) => r.kind === 'income').reduce((s, r) => s + num(r.amount), 0)
    const expense = monthTx.filter((r) => r.kind === 'expense').reduce((s, r) => s + num(r.amount), 0)
    const active = g.filter((r) => r.status === 'active')
    const open = tk.filter((r) => r.status !== 'done')
    const overdue = open.filter((r) => r.due_date && str(r.due_date) < todayIso()).length
    const best = h.reduce((m, r) => Math.max(m, streak(checkinsOf(r))), 0)
    const next = tr.filter((r) => r.status !== 'done' && r.start_date && str(r.start_date) >= todayIso()).sort((a, b) => str(a.start_date).localeCompare(str(b.start_date)))[0]
    const moods = [...j].sort((a, b) => str(b.entry_date).localeCompare(str(a.entry_date))).slice(0, 7)
    const wealth = computeWealth(f(accounts.rows), f(holdings.rows), f(liabilities.rows), t)
    const rowsByKey: Record<string, RecordRow[]> = {
      goals: goals.rows, finance: tx.rows, health: health.rows, habits: habits.rows, tasks: tasks.rows, travel: trips.rows, journal: journal.rows,
      career: career.rows, hobbies: hobbies.rows, notes: notes.rows, accounts: accounts.rows, holdings: holdings.rows, liabilities: liabilities.rows,
    }
    const together = FEED.flatMap(([key]) => rowsByKey[key].filter((r) => r.visibility === 'shared').map((r) => ({ key, r })))
      .sort((a, b) => str(b.r.updated_at).localeCompare(str(a.r.updated_at))).slice(0, 6)
    return {
      active, avgProgress: active.length ? Math.round(active.reduce((s, r) => s + num(r.progress), 0) / active.length) : 0,
      income, expense, open: open.length, overdue, best, next, wealth,
      mood: moods.length ? (moods.reduce((s, r) => s + num(r.mood), 0) / moods.length).toFixed(1) : '–',
      spend: groupSum(monthTx.filter((r) => r.kind === 'expense'), (r) => str(r.category), (r) => num(r.amount)),
      months: incomeExpenseByMonth(t),
      goalBars: active.slice(0, 8).map((r) => ({ name: str(r.title), value: num(r.progress) })),
      together,
    }
  }, [goals.rows, tx.rows, health.rows, habits.rows, tasks.rows, trips.rows, journal.rows, accounts.rows, holdings.rows, liabilities.rows, career.rows, hobbies.rows, notes.rows, scope, me])

  const hasWealth = d.wealth.totalAssets + d.wealth.totalLiabilities > 0
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Hello, {session!.user.displayName} 👋</h1>
          <p className="text-sm text-stone-500">{session!.household?.name} · {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        </div>
        <select aria-label="Dashboard scope" className={`${inputCls} !w-auto`} value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
          {SCOPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </header>

      {loading ? <Spinner /> : error ? <ErrorState message={error} onRetry={() => all.forEach((a) => void a.reload())} /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-7">
            <Stat to="/finance" label="Net worth" value={hasWealth ? money(d.wealth.netWorth) : '—'} sub={hasWealth ? `${money(d.wealth.totalAssets)} assets` : 'add accounts & investments'} />
            <Stat to="/finance?tab=cashflow" label="Net this month" value={money(d.income - d.expense)} sub={`${money(d.income)} in · ${money(d.expense)} out`} />
            <Stat to="/aims" label="Active goals" value={String(d.active.length)} sub={`${d.avgProgress}% avg progress`} />
            <Stat to="/misc" label="Open tasks" value={String(d.open)} sub={d.overdue ? `${d.overdue} overdue` : 'none overdue'} />
            <Stat to="/health?tab=habits" label="Best streak" value={`${d.best}d`} sub="across habits" />
            <Stat to="/aims?tab=travel" label="Next trip" value={d.next ? str(d.next.destination) : '—'} sub={d.next ? str(d.next.start_date) : 'nothing booked'} />
            <Stat to="/memories" label="Recent mood" value={String(d.mood)} sub="last 7 entries (of 5)" />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <AllocationCard title="Asset allocation" data={d.wealth.assetGroups} empty="Add accounts and investments in Finances & Wealth" />
            <PieCard title="Spending this month" data={d.spend} />
            <Card title="Income vs expenses">
              {d.months.length === 0 ? <p className="py-8 text-center text-sm text-stone-400">Not enough data yet</p> : (
                <div className="h-56"><ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.months}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} width={50} /><Tooltip /><Legend />
                    <Bar isAnimationActive={false} dataKey="income" fill={PALETTE[1]} radius={[4, 4, 0, 0]} /><Bar isAnimationActive={false} dataKey="expense" fill={PALETTE[0]} radius={[4, 4, 0, 0]} /></BarChart>
                </ResponsiveContainer></div>
              )}
            </Card>
            <BarCard title="Active goal progress (%)" unit="%" data={d.goalBars} />
            <Card title="Shared with each other — recent" className="md:col-span-2">
              {d.together.length === 0 ? <p className="py-6 text-center text-sm text-stone-400">Nothing shared yet. Mark items “Shared with partner” to see them here.</p> : (
                <ul className="divide-y divide-stone-100">
                  {d.together.map(({ key, r }) => (
                    <li key={r.id}>
                      <Link to={MODULE_ROUTE[key]} className="flex min-h-11 items-center gap-2 py-2 text-sm hover:text-rose-600">
                        <Globe className="h-4 w-4 shrink-0 text-rose-500" />
                        <span className="min-w-0 flex-1 truncate">{str(r.title || r.name || r.destination || r.note || r.category || r.metric)}</span>
                        <span className="shrink-0 text-xs text-stone-400">{moduleByKey(key).label} · {r.owner_id === me ? 'You' : nameOf(r.owner_id)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
