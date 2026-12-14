import { useMemo, useState } from 'react'
import { Globe, Lock, Pencil, Plus, Trash2, Wallet } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useAuth } from '../../auth/AuthContext'
import { cardFields } from '../../data/finance'
import type { Field } from '../../data/modules'
import type { RecordRow } from '../../data/types'
import { money, todayIso } from '../../lib/analytics'
import { CARD_CATEGORIES, computeCard, remainingFor, statementMonthFor, toCard, toPay, toTxn, type CardResult, type Statement } from '../../lib/cards'
import { addMonths, dateLabel, EPS, monthLabel, round2 } from '../../lib/dates'
import type { FinanceHooks } from '../../lib/useFinanceData'
import { PALETTE } from '../../components/charts'
import { BackButton, Kpi, Notice, Progress, StatusPill, useRecordDialogs } from '../../components/finance-ui'
import { Button, Card, EmptyState } from '../../components/ui'
import { TRACKING_NOTICE } from './LoansTab'

const OPENING = 'opening'

export function CardsTab({ fx }: { fx: FinanceHooks }) {
  const { session } = useAuth()
  const me = session!.user.id
  const today = todayIso()
  const [selected, setSelected] = useState<string | null>(null)

  const results = useMemo(() => new Map(fx.cards.rows.map((c) => [
    c.id, computeCard(toCard(c), fx.cardTxns.rows.filter((t) => t.card_id === c.id).map(toTxn), fx.cardPays.rows.filter((p) => p.card_id === c.id).map(toPay), today),
  ])), [fx.cards.rows, fx.cardTxns.rows, fx.cardPays.rows, today])

  const cardDialogs = useRecordDialogs({ singular: 'credit card', fields: cardFields, hook: fx.cards, me, validate: (v) => {
    if (Number(v.opening_balance) > 0 && String(v.opening_as_of) > today) throw new Error('“Balance as of” can’t be in the future.')
  } })

  if (fx.trackingUnavailable) return TRACKING_NOTICE
  const sel = fx.cards.rows.find((c) => c.id === selected)
  if (sel) return <CardDetail fx={fx} card={sel} res={results.get(sel.id)!} back={() => setSelected(null)} dialogs={cardDialogs} />

  const active = fx.cards.rows.filter((c) => c.status !== 'closed')
  const sum = (f: (r: CardResult) => number) => round2(active.reduce((s, c) => s + f(results.get(c.id)!), 0))
  const limit = active.reduce((s, c) => s + Number(c.credit_limit), 0)
  const utilized = sum((r) => r.utilized)
  const nextDues = active.map((c) => ({ c, s: results.get(c.id)!.nextDue })).filter((x) => x.s?.dueDate).sort((a, b) => a.s!.dueDate!.localeCompare(b.s!.dueDate!))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-stone-500">Monthly statements are generated automatically from your billing cycle. Add purchases, then pay each bill when it’s due.</p>
        <Button onClick={() => cardDialogs.openNew()}><Plus className="h-4 w-4" /> Add credit card</Button>
      </div>
      {fx.cards.rows.length === 0 ? (
        <EmptyState title="No credit cards yet" hint="Add a card with its billing cycle and due date to see each month’s bill, what’s unbilled, and what’s left to pay." action={<Button onClick={() => cardDialogs.openNew()}><Plus className="h-4 w-4" /> Add your first card</Button>} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kpi label="Total limit" value={money(limit)} />
            <Kpi label="Utilized" value={money(utilized)} sub={limit > 0 ? `${((utilized / limit) * 100).toFixed(0)}% of limit` : undefined} />
            <Kpi label="Available" value={money(sum((r) => r.available))} />
            <Kpi label="Outstanding" value={money(sum((r) => r.outstanding))} sub={`billed ${money(sum((r) => r.billedRemaining))} · unbilled ${money(sum((r) => r.unbilled))}`} />
            <Kpi label="Next due" value={nextDues[0] ? dateLabel(nextDues[0].s!.dueDate!) : '—'} tone={nextDues[0] && nextDues[0].s!.status === 'overdue' ? 'bad' : undefined} sub={nextDues[0] ? `${nextDues[0].c.name} · ${money(nextDues[0].s!.remaining)}` : 'nothing due'} />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {fx.cards.rows.map((c) => {
              const r = results.get(c.id)!
              return (
                <button key={c.id} onClick={() => setSelected(c.id)} aria-label={`Open ${c.name}`}
                  className="min-w-0 rounded-xl border border-stone-200 bg-white p-4 text-left shadow-sm transition hover:border-rose-300">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><h3 className="truncate font-semibold">{String(c.name)}</h3>
                      <p className="flex items-center gap-1 text-xs text-stone-500">{c.visibility === 'shared' ? <Globe className="h-3 w-3 text-rose-500" /> : <Lock className="h-3 w-3" />}{String(c.bank || 'Card')} · bill on the {Number(c.statement_day)}th</p></div>
                    <StatusPill status={r.overdue.length ? 'overdue' : String(c.status)} />
                  </div>
                  <p className="mt-2 text-2xl font-bold tabular-nums">{money(r.outstanding)} <span className="text-xs font-normal text-stone-500">outstanding</span></p>
                  <div className="mt-2"><Progress pct={r.utilizationPct} label={`${c.name} utilization`} tone={r.utilizationPct > 70 ? 'red' : r.utilizationPct > 30 ? 'amber' : 'emerald'} /></div>
                  <p className="mt-1 text-xs text-stone-500">{money(r.utilized)} of {money(Number(c.credit_limit))} used · {money(r.available)} available</p>
                  {r.nextDue?.dueDate && <p className="mt-1 text-xs text-stone-500">Next bill {money(r.nextDue.remaining)} due {dateLabel(r.nextDue.dueDate)} · <StatusPill status={r.nextDue.status} /></p>}
                </button>
              )
            })}
          </div>
        </>
      )}
      {cardDialogs.dialogs}
    </div>
  )
}

function CardDetail({ fx, card, res, back, dialogs }: { fx: FinanceHooks; card: RecordRow; res: CardResult; back: () => void; dialogs: ReturnType<typeof useRecordDialogs> }) {
  const { session, nameOf } = useAuth()
  const me = session!.user.id
  const today = todayIso()
  const c = toCard(card)
  const txns = fx.cardTxns.rows.filter((t) => t.card_id === card.id).sort((a, b) => String(b.txn_date).localeCompare(String(a.txn_date)))
  const pays = fx.cardPays.rows.filter((p) => p.card_id === card.id).sort((a, b) => String(b.paid_on).localeCompare(String(a.paid_on)))
  const monthKey = (s: Statement) => s.month ?? OPENING
  const stmtLabel = (s: Statement) => (s.month === null ? 'Earlier dues (opening balance)' : `${monthLabel(s.month)} statement`)

  const remainingOf = (key: string, editing?: RecordRow | null) => {
    const base = remainingFor(res, key === OPENING ? null : key)
    const own = editing && String(editing.statement_month ?? OPENING) === key ? Number(editing.amount) : 0
    return round2(Math.max(0, base + own))
  }
  const txnMonths = (editing: RecordRow | null) => {
    const set = new Set<string>(res.statements.map((s) => s.month).filter((m): m is string => !!m))
    set.add(res.openMonth); set.add(addMonths(res.openMonth, 1))
    if (editing?.statement_month) set.add(String(editing.statement_month))
    return [...set].sort()
  }
  const txnFields = (editing: RecordRow | null): Field[] => {
    const months = txnMonths(editing)
    return [
      { name: 'txn_date', label: 'Date', type: 'date', required: true, default: today },
      { name: 'kind', label: 'Type', type: 'select', options: ['purchase', 'refund'], optionLabels: { purchase: 'Purchase / spend', refund: 'Refund / reversal' }, default: 'purchase' },
      { name: 'amount', label: 'Amount', type: 'number', min: 0.01, required: true },
      { name: 'category', label: 'Category', type: 'select', options: CARD_CATEGORIES, default: 'Shopping' },
      { name: 'description', label: 'Description', type: 'text', default: '' },
      { name: 'statement_month', label: 'Goes on which bill', type: 'select', options: months, optionLabels: Object.fromEntries(months.map((m) => [m, `${monthLabel(m)} statement`])),
        default: statementMonthFor(today, c.statement_day), syncFrom: { field: 'txn_date', fn: (d) => (d ? statementMonthFor(String(d), c.statement_day) : '') },
        help: 'Picked from the date and your billing cycle. Change it only if the bank billed it differently.' },
    ]
  }
  const payFields = (editing: RecordRow | null): Field[] => {
    const owed = res.statements.filter((s) => s.remaining > EPS || (editing && String(editing.statement_month ?? OPENING) === monthKey(s)))
    const keys = owed.map(monthKey)
    const first = owed.find((s) => s.generated) ?? owed[0]
    return [
      { name: 'statement_month', label: 'Pay which bill', type: 'select', options: keys, optionLabels: Object.fromEntries(res.statements.map((s) => [monthKey(s), `${stmtLabel(s)} · ${money(remainingOf(monthKey(s), editing))} left${s.dueDate ? ` · due ${dateLabel(s.dueDate)}` : ''}`])),
        required: true, default: first ? monthKey(first) : '' },
      { name: 'amount', label: 'Amount paid', type: 'number', min: 0.01, required: true, default: first ? remainingOf(monthKey(first)) : '', syncFrom: { field: 'statement_month', fn: (k) => remainingOf(String(k)) }, help: 'Pay the full bill or any part of it.' },
      { name: 'paid_on', label: 'Payment date', type: 'date', required: true, default: today },
    ]
  }
  const txnDialogs = useRecordDialogs({
    singular: 'card transaction', fields: txnFields, hook: fx.cardTxns, me, child: true, fixed: { card_id: card.id },
    validate: (v) => {
      if (String(v.txn_date) > today) throw new Error('A transaction can’t be dated in the future.')
    },
  })
  const payDialogs = useRecordDialogs({
    singular: 'card payment', fields: payFields, hook: fx.cardPays, me, child: true, fixed: { card_id: card.id },
    transform: (v) => ({ ...v, statement_month: v.statement_month === OPENING || v.statement_month === '' ? null : v.statement_month }),
    validate: (v, editing) => {
      if (String(v.paid_on) > today) throw new Error('A payment can’t be dated in the future.')
      const key = v.statement_month === null ? OPENING : String(v.statement_month)
      const rem = remainingOf(key, editing)
      if (rem <= EPS) throw new Error('That bill is already fully paid.')
      if (Number(v.amount) > rem + EPS) throw new Error(`That bill only has ${money(rem)} left to pay.`)
      const dup = pays.find((p) => p.id !== editing?.id && p.paid_on === v.paid_on && Number(p.amount) === Number(v.amount) && (p.statement_month ?? null) === (v.statement_month ?? null))
      if (dup) throw new Error('This exact payment is already recorded.')
    },
  })
  const owner = card.owner_id === me ? 'You' : nameOf(String(card.owner_id))
  const unbilledTxns = txns.filter((t) => t.statement_month === res.openMonth)
  const trend = res.statements.filter((s) => s.month).map((s) => ({ name: monthLabel(s.month!), Spend: s.purchases, Refunds: s.refunds, Paid: s.paid }))
  const byCat = useMemo(() => {
    const m = new Map<string, number>()
    for (const t of txns) if (t.kind === 'purchase') m.set(String(t.category), (m.get(String(t.category)) ?? 0) + Number(t.amount))
    return [...m].sort((a, b) => b[1] - a[1])
  }, [txns])
  const payNow = res.statements.some((s) => s.remaining > EPS)

  return (
    <div className="space-y-4">
      <BackButton onClick={back}>All cards</BackButton>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-xl font-bold">{String(card.name)} <StatusPill status={res.overdue.length ? 'overdue' : String(card.status)} /></h2>
          <p className="flex items-center gap-1 text-sm text-stone-500">{card.visibility === 'shared' ? <Globe className="h-3.5 w-3.5 text-rose-500" /> : <Lock className="h-3.5 w-3.5" />}{String(card.bank || 'Card')} · {owner} · statement on the {c.statement_day}th · payment due on the {c.payment_due_day}th</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => txnDialogs.openNew()}><Plus className="h-4 w-4" /> Add transaction</Button>
          <Button variant="soft" onClick={() => payDialogs.openNew()} disabled={!payNow}><Wallet className="h-4 w-4" /> Pay bill</Button>
          <Button variant="soft" aria-label="Edit card" className="!min-h-11 !px-4" onClick={() => dialogs.openEdit(card)}><Pencil className="h-5 w-5" /> Edit</Button>
          {card.owner_id === me && <Button variant="danger" aria-label="Delete card" className="!min-h-11 !px-4" onClick={() => dialogs.askDelete(card)}><Trash2 className="h-5 w-5" /> Delete</Button>}
        </div>
      </header>

      {res.overdue.length > 0 && <Notice tone="bad">{res.overdue.length} bill{res.overdue.length > 1 ? 's are' : ' is'} overdue — {money(round2(res.overdue.reduce((s, x) => s + x.remaining, 0)))} unpaid.</Notice>}
      {res.outstanding < -EPS && <Notice>This card is in credit by {money(-res.outstanding)} (refunds or overpayment).</Notice>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="card-kpis">
        <Kpi label="Credit limit" value={money(c.credit_limit)} />
        <Kpi label="Utilized" value={money(res.utilized)} sub={`${res.utilizationPct.toFixed(0)}% of limit`} />
        <Kpi label="Available" value={money(res.available)} tone="good" />
        <Kpi label="Outstanding" value={money(res.outstanding)} sub={`billed ${money(res.billedRemaining)} · unbilled ${money(res.unbilled)}`} />
      </div>
      <Progress pct={res.utilizationPct} label="Credit utilization" tone={res.utilizationPct > 70 ? 'red' : res.utilizationPct > 30 ? 'amber' : 'emerald'} />

      <Card title="Monthly statements">
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="w-full min-w-[760px] text-sm" data-testid="card-statements">
            <thead><tr className="border-b border-stone-200 text-left text-xs uppercase tracking-wide text-stone-500">
              <th className="py-2 pr-2">Statement</th><th className="pr-2">Generated</th><th className="pr-2">Due date</th><th className="pr-2 text-right">Bill</th><th className="pr-2 text-right">Paid</th><th className="pr-2 text-right">Remaining</th><th className="pr-2">Status</th><th />
            </tr></thead>
            <tbody>
              {[...res.statements].reverse().map((s) => (
                <tr key={monthKey(s)} className="border-b border-stone-100 align-middle">
                  <td className="py-2 pr-2 font-medium">{s.month === null ? 'Earlier dues' : monthLabel(s.month)}<span className="block text-xs font-normal text-stone-400">{s.txnCount} transaction{s.txnCount === 1 ? '' : 's'}</span></td>
                  <td className="pr-2 whitespace-nowrap">{s.statementDate ? dateLabel(s.statementDate) : '—'}</td>
                  <td className="pr-2 whitespace-nowrap">{s.dueDate ? dateLabel(s.dueDate) : '—'}</td>
                  <td className="pr-2 text-right tabular-nums">{money(s.total)}</td>
                  <td className="pr-2 text-right tabular-nums">{s.paid > 0 ? money(s.paid) : '—'}</td>
                  <td className="pr-2 text-right tabular-nums">{money(s.remaining)}</td>
                  <td className="pr-2"><StatusPill status={s.status} /></td>
                  <td className="whitespace-nowrap text-right">
                    {s.generated && s.remaining > EPS && (
                      <>
                        <Button variant="soft" className="!min-h-9 !px-2 !py-1 text-xs" aria-label={`Pay ${stmtLabel(s)} in full`} onClick={() => payDialogs.openNew({ statement_month: monthKey(s), amount: s.remaining })}>Pay in full</Button>
                        <Button variant="ghost" className="!min-h-9 !px-2 !py-1 text-xs" aria-label={`Part-pay ${stmtLabel(s)}`} onClick={() => payDialogs.openNew({ statement_month: monthKey(s), amount: '' })}>Part-pay</Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-stone-500">Unbilled spend ({money(res.unbilled)}) is not due yet. It becomes a bill on the statement date. Paying a bill reduces what you owe — it is not counted as spending again.</p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Spend by statement">
          {trend.length === 0 ? <p className="py-6 text-center text-sm text-stone-400">No statements yet.</p> : (
            <div className="h-56"><ResponsiveContainer width="100%" height="100%">
              <BarChart data={trend}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} width={50} /><Tooltip formatter={(v) => money(Number(v))} /><Legend />
                <Bar isAnimationActive={false} dataKey="Spend" fill={PALETTE[0]} /><Bar isAnimationActive={false} dataKey="Paid" fill={PALETTE[1]} /></BarChart>
            </ResponsiveContainer></div>
          )}
        </Card>
        <Card title="Spend by category">
          {byCat.length === 0 ? <p className="py-6 text-center text-sm text-stone-400">No purchases yet.</p> : (
            <ul className="space-y-2 text-sm">{byCat.map(([k, v]) => (<li key={k} className="flex justify-between gap-2"><span>{k}</span><span className="tabular-nums">{money(v)}</span></li>))}</ul>
          )}
        </Card>
      </div>

      <Card title={`Unbilled transactions — ${monthLabel(res.openMonth)} statement`}>
        {unbilledTxns.length === 0 ? <p className="py-4 text-center text-sm text-stone-400">Nothing unbilled right now.</p> : <TxnList rows={unbilledTxns} me={me} nameOf={nameOf} dialogs={txnDialogs} owner={card.owner_id === me} />}
      </Card>
      <Card title="All transactions">
        {txns.length === 0 ? <p className="py-4 text-center text-sm text-stone-400">No transactions yet.</p> : <TxnList rows={txns} me={me} nameOf={nameOf} dialogs={txnDialogs} owner={card.owner_id === me} />}
      </Card>
      <Card title="Bill payments">
        {pays.length === 0 ? <p className="py-4 text-center text-sm text-stone-400">No payments yet.</p> : (
          <ul className="divide-y divide-stone-100" data-testid="card-payments">
            {pays.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <span className="w-28 shrink-0 text-stone-500">{dateLabel(String(p.paid_on))}</span>
                <span className="min-w-[9rem] flex-1">{p.statement_month ? `${monthLabel(String(p.statement_month))} bill` : 'Earlier dues'}</span>
                <span className="font-semibold tabular-nums">{money(Number(p.amount))}</span>
                <span className="text-xs text-stone-400">{p.owner_id === me ? 'You' : nameOf(String(p.owner_id))}</span>
                <Button variant="ghost" className="!min-h-11 !min-w-11 !p-3" aria-label="Edit payment" onClick={() => payDialogs.openEdit({ ...p, statement_month: p.statement_month ?? OPENING })}><Pencil className="h-4 w-4" /></Button>
                {(p.owner_id === me || card.owner_id === me) && <Button variant="ghost" className="!min-h-11 !min-w-11 !p-3 hover:!text-red-600" aria-label="Delete payment" onClick={() => payDialogs.askDelete(p)}><Trash2 className="h-4 w-4" /></Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {txnDialogs.dialogs}{payDialogs.dialogs}{dialogs.dialogs}
    </div>
  )
}

function TxnList({ rows, me, nameOf, dialogs, owner }: { rows: RecordRow[]; me: string; nameOf: (id: string) => string; dialogs: ReturnType<typeof useRecordDialogs>; owner: boolean }) {
  return (
    <ul className="divide-y divide-stone-100" data-testid="card-txns">
      {rows.map((t) => (
        <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
          <span className="w-28 shrink-0 text-stone-500">{dateLabel(String(t.txn_date))}</span>
          <span className="min-w-[9rem] flex-1">{String(t.description || t.category)} <span className="text-xs text-stone-400">· {String(t.category)}</span></span>
          <span className={`font-semibold tabular-nums ${t.kind === 'refund' ? 'text-emerald-600' : ''}`}>{t.kind === 'refund' ? '−' : ''}{money(Number(t.amount))}</span>
          <span className="text-xs text-stone-400">{t.owner_id === me ? 'You' : nameOf(String(t.owner_id))}</span>
          <Button variant="ghost" className="!min-h-11 !min-w-11 !p-3" aria-label="Edit transaction" onClick={() => dialogs.openEdit(t)}><Pencil className="h-4 w-4" /></Button>
          {(t.owner_id === me || owner) && <Button variant="ghost" className="!min-h-11 !min-w-11 !p-3 hover:!text-red-600" aria-label="Delete transaction" onClick={() => dialogs.askDelete(t)}><Trash2 className="h-4 w-4" /></Button>}
        </li>
      ))}
    </ul>
  )
}
