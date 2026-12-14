import { useMemo, useState } from 'react'
import { Globe, Lock, Pencil, Plus, Trash2 } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useAuth } from '../../auth/AuthContext'
import { goalFieldsBase } from '../../data/finance'
import type { Field } from '../../data/modules'
import type { RecordRow } from '../../data/types'
import { money, todayIso } from '../../lib/analytics'
import { dateLabel, EPS, monthLabel } from '../../lib/dates'
import { goalStats, toEntry, toGoal, type GoalStats } from '../../lib/savings'
import type { FinanceHooks } from '../../lib/useFinanceData'
import { PALETTE } from '../../components/charts'
import { BackButton, Kpi, Notice, Progress, StatusPill, useRecordDialogs } from '../../components/finance-ui'
import { Button, Card, EmptyState } from '../../components/ui'
import { TRACKING_NOTICE } from './LoansTab'

const KIND_LABEL: Record<string, string> = { contribution: 'Contribution (money added)', withdrawal: 'Withdrawal (money taken out)', interest: 'Interest / returns earned' }

export function SavingsTab({ fx }: { fx: FinanceHooks }) {
  const { session } = useAuth()
  const me = session!.user.id
  const today = todayIso()
  const [selected, setSelected] = useState<string | null>(null)
  const accOptions = fx.accounts.rows.map((a) => a.id)
  const accLabels = Object.fromEntries(fx.accounts.rows.map((a) => [a.id, String(a.name)]))

  const stats = useMemo(() => {
    const entries = fx.goalEntries.rows.map(toEntry)
    return new Map(fx.goals.rows.map((g) => [g.id, goalStats(toGoal(g), entries.filter((e) => e.goal_id === g.id), today)]))
  }, [fx.goals.rows, fx.goalEntries.rows, today])

  const goalDialogs = useRecordDialogs({ singular: 'savings goal', fields: goalFieldsBase(accOptions, accLabels), hook: fx.goals, me, validate: (v) => {
    if (Number(v.target_amount) <= 0) throw new Error('Target amount must be more than zero.')
  } })

  if (fx.trackingUnavailable) return TRACKING_NOTICE
  const sel = fx.goals.rows.find((g) => g.id === selected)
  if (sel) return <GoalDetail fx={fx} goal={sel} st={stats.get(sel.id)!} back={() => setSelected(null)} dialogs={goalDialogs} />

  const total = fx.goals.rows.reduce((s, g) => s + stats.get(g.id)!.balance, 0)
  const target = fx.goals.rows.reduce((s, g) => s + Number(g.target_amount), 0)
  const ef = fx.goals.rows.find((g) => g.is_emergency_fund)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-stone-500">Create a goal such as Emergency Fund, then log every contribution, withdrawal and bit of interest. The balance is always worked out from those entries.</p>
        <Button onClick={() => goalDialogs.openNew()}><Plus className="h-4 w-4" /> Add savings goal</Button>
      </div>
      {fx.goals.rows.length === 0 ? (
        <EmptyState title="No savings goals yet" hint="Start with an emergency fund. Add what you already have as the initial balance, then log what you add each month." action={<Button onClick={() => goalDialogs.openNew({ name: 'Emergency Fund', is_emergency_fund: true })}><Plus className="h-4 w-4" /> Create emergency fund</Button>} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Saved across goals" value={money(total)} />
            <Kpi label="Combined target" value={money(target)} sub={target > 0 ? `${Math.min(100, (total / target) * 100).toFixed(0)}% there` : undefined} />
            {ef && <Kpi label="Emergency fund" value={money(stats.get(ef.id)!.balance)} sub={`${stats.get(ef.id)!.pct.toFixed(0)}% of ${money(Number(ef.target_amount))}`} tone={stats.get(ef.id)!.reached ? 'good' : undefined} />}
            <Kpi label="Goals" value={String(fx.goals.rows.length)} sub={`${[...stats.values()].filter((s) => s.reached).length} reached`} />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {fx.goals.rows.map((g) => {
              const s = stats.get(g.id)!
              return (
                <button key={g.id} onClick={() => setSelected(g.id)} aria-label={`Open ${g.name}`} className="min-w-0 rounded-xl border border-stone-200 bg-white p-4 text-left shadow-sm transition hover:border-rose-300">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><h3 className="truncate font-semibold">{String(g.name)}{g.is_emergency_fund ? ' 🛟' : ''}</h3>
                      <p className="flex items-center gap-1 text-xs text-stone-500">{g.visibility === 'shared' ? <Globe className="h-3 w-3 text-rose-500" /> : <Lock className="h-3 w-3" />}{String(g.destination || 'Savings')}</p></div>
                    {s.reached && <StatusPill status="paid" />}
                  </div>
                  <p className="mt-2 text-2xl font-bold tabular-nums">{money(s.balance)} <span className="text-xs font-normal text-stone-500">of {money(Number(g.target_amount))}</span></p>
                  <div className="mt-2"><Progress pct={s.pct} label={`${g.name} progress`} tone="emerald" /></div>
                  <p className="mt-1 text-xs text-stone-500">{s.pct.toFixed(0)}% · {money(s.remaining)} to go{s.estimatedCompletion ? ` · on pace for ${monthLabel(s.estimatedCompletion)}` : ''}</p>
                </button>
              )
            })}
          </div>
        </>
      )}
      {goalDialogs.dialogs}
    </div>
  )
}

function GoalDetail({ fx, goal, st, back, dialogs }: { fx: FinanceHooks; goal: RecordRow; st: GoalStats; back: () => void; dialogs: ReturnType<typeof useRecordDialogs> }) {
  const { session, nameOf } = useAuth()
  const me = session!.user.id
  const today = todayIso()
  const g = toGoal(goal)
  const entries = fx.goalEntries.rows.filter((e) => e.goal_id === goal.id).sort((a, b) => String(b.entry_date).localeCompare(String(a.entry_date)))
  const accOptions = ['', ...fx.accounts.rows.map((a) => a.id)]
  const accLabels = { '': 'None — money came from / went elsewhere', ...Object.fromEntries(fx.accounts.rows.map((a) => [a.id, String(a.name)])) }
  const fields = (): Field[] => [
    { name: 'kind', label: 'Type', type: 'select', options: ['contribution', 'withdrawal', 'interest'], optionLabels: KIND_LABEL, default: 'contribution' },
    { name: 'amount', label: 'Amount', type: 'number', min: 0.01, required: true, help: 'Corrected a mistake? Edit or delete the entry — the balance recalculates.' },
    { name: 'entry_date', label: 'Date', type: 'date', required: true, default: today },
    { name: 'other_account_id', label: 'Other account (optional)', type: 'select', options: accOptions, optionLabels: accLabels, nullable: true, default: '',
      help: 'Moving money between your own accounts? Pick the account it came from (contribution) or went to (withdrawal). A transfer is not income or expense.' },
    { name: 'note', label: 'Note', type: 'text', default: '' },
  ]
  const dialogsE = useRecordDialogs({
    singular: 'entry', fields, hook: fx.goalEntries, me, child: true, fixed: { goal_id: goal.id },
    validate: (v, editing) => {
      if (String(v.entry_date) > today) throw new Error('An entry can’t be dated in the future.')
      if (v.kind === 'withdrawal') {
        const ownBack = editing && editing.kind === 'withdrawal' ? Number(editing.amount) : 0
        const ownFwd = editing && editing.kind === 'contribution' ? Number(editing.amount) : 0
        const ownInt = editing && editing.kind === 'interest' ? Number(editing.amount) : 0
        const avail = st.balance + ownBack - ownFwd - ownInt
        if (Number(v.amount) > avail + EPS) throw new Error(`You can’t withdraw more than the ${money(Math.max(0, avail))} in this goal.`)
      }
      const dup = entries.find((e) => e.id !== editing?.id && e.kind === v.kind && e.entry_date === v.entry_date && Number(e.amount) === Number(v.amount) && (e.note ?? '') === (v.note ?? ''))
      if (dup) throw new Error('This exact entry is already recorded.')
    },
  })
  const chart = st.monthly.map((m) => ({ name: monthLabel(m.month), Balance: m.balance, Added: m.contributed, Withdrawn: m.withdrawn, Interest: m.interest }))
  const owner = goal.owner_id === me ? 'You' : nameOf(String(goal.owner_id))
  const acct = g.account_id ? fx.accounts.rows.find((a) => a.id === g.account_id) : null

  return (
    <div className="space-y-4">
      <BackButton onClick={back}>All goals</BackButton>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-xl font-bold">{String(goal.name)} {st.reached && <StatusPill status="paid" />}</h2>
          <p className="flex items-center gap-1 text-sm text-stone-500">{goal.visibility === 'shared' ? <Globe className="h-3.5 w-3.5 text-rose-500" /> : <Lock className="h-3.5 w-3.5" />}{String(goal.destination || 'Savings')}{acct ? ` · inside ${String(acct.name)}` : ''} · {owner}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => dialogsE.openNew()}><Plus className="h-4 w-4" /> Add entry</Button>
          <Button variant="soft" aria-label="Edit goal" className="!min-h-11 !px-4" onClick={() => dialogs.openEdit(goal)}><Pencil className="h-5 w-5" /> Edit</Button>
          {goal.owner_id === me && <Button variant="danger" aria-label="Delete goal" className="!min-h-11 !px-4" onClick={() => dialogs.askDelete(goal)}><Trash2 className="h-5 w-5" /> Delete</Button>}
        </div>
      </header>
      {acct && <Notice>This goal sits inside “{String(acct.name)}”, so it is not added to net worth a second time.</Notice>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="goal-kpis">
        <Kpi label="Current balance" value={money(st.balance)} tone={st.reached ? 'good' : undefined} />
        <Kpi label="Target" value={money(g.target_amount)} sub={g.target_date ? `by ${dateLabel(String(goal.target_date))}` : undefined} />
        <Kpi label="Remaining" value={money(st.remaining)} sub={`${st.pct.toFixed(1)}% complete`} />
        <Kpi label="Interest earned" value={money(st.interest)} sub={`added ${money(st.contributions)} · taken ${money(st.withdrawals)}`} />
      </div>
      <Progress pct={st.pct} label="Goal progress" tone="emerald" />
      <p className="text-sm text-stone-500">
        {st.reached ? 'Goal reached 🎉' : st.estimatedCompletion ? `At your recent pace (${money(st.avgMonthlyNet)}/month) you’ll reach it in ${monthLabel(st.estimatedCompletion)}.` : 'Add a few monthly contributions to see an estimated completion date.'}
        {st.neededPerMonth != null && !st.reached && <> To hit the target date you need about {money(st.neededPerMonth)} a month.</>}
        {goal.monthly_target ? <> Monthly target: {money(Number(goal.monthly_target))}.</> : null}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Balance over time">
          <div className="h-56"><ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={10} interval="preserveStartEnd" /><YAxis fontSize={11} width={55} /><Tooltip formatter={(v) => money(Number(v))} />
              <Area isAnimationActive={false} type="monotone" dataKey="Balance" stroke={PALETTE[1]} fill={PALETTE[1]} fillOpacity={0.2} /></AreaChart>
          </ResponsiveContainer></div>
        </Card>
        <Card title="Added each month">
          <div className="h-56"><ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={10} interval="preserveStartEnd" /><YAxis fontSize={11} width={55} /><Tooltip formatter={(v) => money(Number(v))} /><Legend />
              <Bar isAnimationActive={false} dataKey="Added" fill={PALETTE[1]} /><Bar isAnimationActive={false} dataKey="Withdrawn" fill={PALETTE[0]} /><Bar isAnimationActive={false} dataKey="Interest" fill={PALETTE[2]} /></BarChart>
          </ResponsiveContainer></div>
        </Card>
      </div>
      <Card title="Month by month">
        {st.monthly.length === 0 ? <p className="py-4 text-center text-sm text-stone-400">No activity yet.</p> : (
          <div className="-mx-4 overflow-x-auto px-4"><table className="w-full min-w-[520px] text-sm" data-testid="goal-months">
            <thead><tr className="border-b border-stone-200 text-left text-xs uppercase tracking-wide text-stone-500"><th className="py-2">Month</th><th className="text-right">Added</th><th className="text-right">Withdrawn</th><th className="text-right">Interest</th><th className="text-right">Balance</th><th className="pl-3">Monthly target</th></tr></thead>
            <tbody>{[...st.monthly].reverse().map((m) => (
              <tr key={m.month} className="border-b border-stone-100"><td className="py-2">{monthLabel(m.month)}</td><td className="text-right tabular-nums">{money(m.contributed)}</td><td className="text-right tabular-nums">{money(m.withdrawn)}</td><td className="text-right tabular-nums">{money(m.interest)}</td><td className="text-right tabular-nums">{money(m.balance)}</td>
                <td className="pl-3 text-xs">{m.targetMet == null ? '—' : m.targetMet ? '✓ met' : 'missed'}</td></tr>))}</tbody>
          </table></div>
        )}
      </Card>
      <Card title="Entries">
        {entries.length === 0 ? <p className="py-4 text-center text-sm text-stone-400">No entries yet. Add your first contribution.</p> : (
          <ul className="divide-y divide-stone-100" data-testid="goal-entries">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <span className="w-28 shrink-0 text-stone-500">{dateLabel(String(e.entry_date))}</span>
                <span className="min-w-[9rem] flex-1 capitalize">{String(e.kind)}{e.other_account_id ? <span className="normal-case text-stone-400"> · {e.kind === 'withdrawal' ? 'to' : 'from'} {String(fx.accounts.rows.find((a) => a.id === e.other_account_id)?.name ?? 'another account')}</span> : null}{e.note ? <span className="normal-case text-stone-400"> · {String(e.note)}</span> : null}</span>
                <span className={`font-semibold tabular-nums ${e.kind === 'withdrawal' ? 'text-red-600' : 'text-emerald-600'}`}>{e.kind === 'withdrawal' ? '−' : '+'}{money(Number(e.amount))}</span>
                <span className="text-xs text-stone-400">{e.owner_id === me ? 'You' : nameOf(String(e.owner_id))}</span>
                <Button variant="ghost" className="!min-h-11 !min-w-11 !p-3" aria-label="Edit entry" onClick={() => dialogsE.openEdit(e)}><Pencil className="h-4 w-4" /></Button>
                {(e.owner_id === me || goal.owner_id === me) && <Button variant="ghost" className="!min-h-11 !min-w-11 !p-3 hover:!text-red-600" aria-label="Delete entry" onClick={() => dialogsE.askDelete(e)}><Trash2 className="h-4 w-4" /></Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {dialogsE.dialogs}{dialogs.dialogs}
    </div>
  )
}
