import { useState, type ReactNode } from 'react'
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import type { RecordRow } from '../data/types'
import { checkinsOf, groupSum, money, monthKey, num, pretty, str, streak } from '../lib/analytics'
import { isTransfer, pct, type Slice } from '../lib/wealth'
import { Card } from './ui'

export const PALETTE = ['#e11d48', '#0d9488', '#d97706', '#7c3aed', '#0284c7', '#65a30d', '#db2777', '#78716c']

const Box = ({ children }: { children: ReactNode }) => (
  <div className="h-56 w-full"><ResponsiveContainer width="100%" height="100%">{children as never}</ResponsiveContainer></div>
)

export function BarCard({ title, data, color = PALETTE[0], unit = '' }: { title: string; data: { name: string; value: number }[]; color?: string; unit?: string }) {
  return (
    <Card title={title}>
      {data.length === 0 ? <p className="py-8 text-center text-sm text-stone-400">Not enough data yet</p> : (
        <Box>
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" fontSize={11} interval={0} tickFormatter={(s: string) => (s.length > 10 ? s.slice(0, 9) + '…' : s)} />
            <YAxis fontSize={11} width={40} />
            <Tooltip formatter={(v) => `${v}${unit}`} />
            <Bar isAnimationActive={false} dataKey="value" fill={color} radius={[4, 4, 0, 0]} />
          </BarChart>
        </Box>
      )}
    </Card>
  )
}
export function PieCard({ title, data }: { title: string; data: { name: string; value: number }[] }) {
  return (
    <Card title={title}>
      {data.length === 0 ? <p className="py-8 text-center text-sm text-stone-400">Not enough data yet</p> : (
        <Box>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80} paddingAngle={2} isAnimationActive={false}>
              {data.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
            </Pie>
            <Tooltip /><Legend />
          </PieChart>
        </Box>
      )}
    </Card>
  )
}
export function LineCard({ title, data, color = PALETTE[1] }: { title: string; data: { name: string; value: number }[]; color?: string }) {
  return (
    <Card title={title}>
      {data.length < 2 ? <p className="py-8 text-center text-sm text-stone-400">Add at least two entries to see a trend</p> : (
        <Box>
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} width={40} /><Tooltip />
            <Line isAnimationActive={false} type="monotone" dataKey="value" stroke={color} strokeWidth={2} dot />
          </LineChart>
        </Box>
      )}
    </Card>
  )
}

const byDate = (rows: RecordRow[], f: string) => [...rows].sort((a, b) => str(a[f]).localeCompare(str(b[f])))

export function incomeExpenseByMonth(rows: RecordRow[]) {
  const months = new Map<string, { name: string; income: number; expense: number }>()
  for (const r of rows) {
    if (isTransfer(r)) continue // moving money between your own pots isn't income or spending
    const k = monthKey(str(r.occurred_on))
    const m = months.get(k) ?? { name: k, income: 0, expense: 0 }
    if (r.kind === 'income') m.income += num(r.amount); else m.expense += num(r.amount)
    months.set(k, m)
  }
  return [...months.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(-6)
}

const METRICS = ['workout', 'weight', 'sleep', 'water', 'steps']
function HealthChart({ rows }: { rows: RecordRow[] }) {
  const [metric, setMetric] = useState('workout')
  const data = byDate(rows.filter((r) => r.metric === metric), 'logged_on').slice(-30).map((r) => ({ name: str(r.logged_on).slice(5), value: num(r.value) }))
  return (
    <div>
      <div className="mb-2 flex gap-1 overflow-x-auto" role="tablist" aria-label="Health metric">
        {METRICS.map((m) => (
          <button key={m} role="tab" aria-selected={m === metric} onClick={() => setMetric(m)}
            className={`rounded-full px-3 py-1 text-xs ${m === metric ? 'bg-teal-600 text-white' : 'bg-stone-100 text-stone-600'}`}>{m}</button>
        ))}
      </div>
      <LineCard title={`${metric} over time`} data={data} />
    </div>
  )
}

export function ModuleCharts({ moduleKey, rows }: { moduleKey: string; rows: RecordRow[] }) {
  if (rows.length === 0) return null
  switch (moduleKey) {
    case 'goals':
      return (
        <div className="grid gap-4 md:grid-cols-2">
          <PieCard title="Goals by status" data={groupSum(rows, (r) => str(r.status), () => 1)} />
          <BarCard title="Progress of open goals (%)" unit="%" data={rows.filter((r) => r.status !== 'done').slice(0, 8).map((r) => ({ name: str(r.title), value: num(r.progress) }))} />
        </div>
      )
    case 'finance': {
      const ie = incomeExpenseByMonth(rows)
      return (
        <div className="grid gap-4 md:grid-cols-2">
          <Card title="Income vs expenses by month">
            {ie.length === 0 ? null : (
              <Box>
                <BarChart data={ie}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} width={45} />
                  <Tooltip /><Legend />
                  <Bar isAnimationActive={false} dataKey="income" fill={PALETTE[1]} radius={[4, 4, 0, 0]} /><Bar isAnimationActive={false} dataKey="expense" fill={PALETTE[0]} radius={[4, 4, 0, 0]} />
                </BarChart>
              </Box>
            )}
          </Card>
          <PieCard title="Spending by category" data={groupSum(rows.filter((r) => r.kind === 'expense' && !isTransfer(r)), (r) => str(r.category), (r) => num(r.amount))} />
        </div>
      )
    }
    case 'career':
      return (
        <div className="grid gap-4 md:grid-cols-2">
          <PieCard title="By status" data={groupSum(rows, (r) => pretty(r.status), () => 1)} />
          <BarCard title="Progress of items in flight (%)" unit="%" color={PALETTE[4]} data={rows.filter((r) => r.status !== 'done').slice(0, 8).map((r) => ({ name: str(r.title), value: num(r.progress) }))} />
        </div>
      )
    case 'hobbies':
      return <BarCard title="Hours spent" unit="h" color={PALETTE[5]} data={rows.map((r) => ({ name: str(r.name), value: num(r.hours_logged) }))} />
    case 'health': return <HealthChart rows={rows} />
    case 'habits':
      return <BarCard title="Current streak (days)" color={PALETTE[2]} data={rows.map((r) => ({ name: str(r.name), value: streak(checkinsOf(r)) }))} />
    case 'tasks':
      return (
        <div className="grid gap-4 md:grid-cols-2">
          <PieCard title="Tasks by status" data={groupSum(rows, (r) => str(r.status), () => 1)} />
          <BarCard title="Open tasks by priority" color={PALETTE[3]} data={['high', 'medium', 'low'].map((p) => ({ name: p, value: rows.filter((r) => r.priority === p && r.status !== 'done').length }))} />
        </div>
      )
    case 'travel':
      return <BarCard title="Budget per trip" color={PALETTE[4]} data={rows.map((r) => ({ name: str(r.destination), value: num(r.budget) }))} />
    case 'journal':
      return <LineCard title="Mood over time (1–5)" color={PALETTE[6]} data={byDate(rows, 'entry_date').slice(-30).map((r) => ({ name: str(r.entry_date).slice(5), value: num(r.mood) }))} />
    default: return null
  }
}

/** Donut + an exact table of amounts and shares, so numbers are readable without hovering. */
export function AllocationCard({ title, data, empty }: { title: string; data: Slice[]; empty: string }) {
  const total = data.reduce((s, d) => s + d.value, 0)
  return (
    <Card title={title}>
      {data.length === 0 ? <p className="py-8 text-center text-sm text-stone-400">{empty}</p> : (
        <div data-testid={`alloc-${title}`}>
          <Box>
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80} paddingAngle={2} isAnimationActive={false}>
                {data.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
              </Pie>
              <Tooltip formatter={(v) => money(Number(v))} />
            </PieChart>
          </Box>
          <ul className="mt-2 space-y-1 text-sm">
            {data.map((d, i) => (
              <li key={d.name} className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} />
                <span className="min-w-0 flex-1 truncate">{d.name}</span>
                <span className="tabular-nums text-stone-600">{money(d.value)}</span>
                <span className="w-12 text-right tabular-nums text-stone-500">{pct(d.value, total).toFixed(1)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}
