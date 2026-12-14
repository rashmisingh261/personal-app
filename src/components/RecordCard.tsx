import { CalendarCheck, Flame, Globe, Lock, Pencil, Trash2, Check } from 'lucide-react'
import type { ModuleDef } from '../data/modules'
import type { RecordRow, Values } from '../data/types'
import { checkinsOf, money, num, pretty, str, streak, todayIso, isoDay } from '../lib/analytics'
import { holdingCost, holdingValue, unvestedValue } from '../lib/wealth'
import { PhotoView } from './PhotoView'
import { Button } from './ui'

const badgeColors: Record<string, string> = {
  done: 'bg-emerald-100 text-emerald-800', active: 'bg-sky-100 text-sky-800', paused: 'bg-amber-100 text-amber-800',
  income: 'bg-emerald-100 text-emerald-800', expense: 'bg-rose-100 text-rose-800',
  todo: 'bg-stone-200 text-stone-700', doing: 'bg-sky-100 text-sky-800',
  idea: 'bg-stone-200 text-stone-700', planned_: '', in_progress: 'bg-sky-100 text-sky-800', exploring: 'bg-amber-100 text-amber-800', planned: 'bg-amber-100 text-amber-800', booked: 'bg-emerald-100 text-emerald-800',
}

export function RecordCard({
  module, row, ownerName, isOwner, onEdit, onDelete, onPatch,
}: {
  module: ModuleDef
  row: RecordRow
  ownerName: string
  isOwner: boolean
  onEdit: () => void
  onDelete: () => void
  onPatch: (v: Values) => Promise<void>
}) {
  const titleField = module.fields.find((f) => f.display === 'title')!
  const badge = module.fields.find((f) => f.display === 'badge')
  const progress = module.fields.find((f) => f.display === 'progress')
  const money_ = module.fields.find((f) => f.display === 'money')
  const photo = module.fields.find((f) => f.display === 'photo')
  const long = module.fields.filter((f) => f.display === 'long' && str(row[f.name]))
  const meta = module.fields.filter((f) => !f.display && str(row[f.name]) !== '')

  const titleText = module.key === 'health'
    ? `${str(row.value)} ${({ workout: 'min', weight: 'kg', sleep: 'hrs', water: 'glasses', steps: 'steps' } as Record<string, string>)[str(row.metric)] ?? ''}`
    : str(row[titleField.name]) || (module.key === 'finance' ? pretty(row.category) : '(untitled)')

  const checks = module.key === 'habits' ? checkinsOf(row) : []
  const doneToday = checks.includes(todayIso())
  const last7 = module.key === 'habits' ? Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return isoDay(d) }) : []

  return (
    <article className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm" data-testid="record-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className={`font-semibold break-words ${row.status === 'done' ? 'text-stone-400 line-through' : ''}`}>{titleText}</h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-stone-500">
            <span className="inline-flex items-center gap-1">
              {row.visibility === 'shared' ? <Globe className="h-3 w-3 text-rose-500" /> : <Lock className="h-3 w-3" />}
              {row.visibility === 'shared' ? 'Shared' : 'Private'} · {ownerName}
            </span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {badge && str(row[badge.name]) && (
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badgeColors[str(row[badge.name])] ?? 'bg-stone-100 text-stone-700'}`}>{pretty(row[badge.name])}</span>
          )}
          <Button variant="ghost" aria-label={`Edit ${titleText}`} onClick={onEdit} className="!p-2.5 min-w-10"><Pencil className="h-4 w-4" /></Button>
          {isOwner && <Button variant="ghost" aria-label={`Delete ${titleText}`} onClick={onDelete} className="!p-2.5 min-w-10 hover:!text-red-600"><Trash2 className="h-4 w-4" /></Button>}
        </div>
      </div>

      {money_ && <p className="mt-2 text-lg font-semibold">{row.kind === 'income' ? '+' : row.kind === 'expense' ? '−' : ''}{money(num(row[money_.name]))}</p>}
      {meta.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-stone-600">
          {meta.map((f) => <span key={f.name}><span className="text-stone-400">{f.label.split(' (')[0]}:</span> {f.type === 'select' ? pretty(row[f.name]) : str(row[f.name])}</span>)}
        </p>
      )}
      {module.key === 'holdings' && (
        <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
          <div><dt className="text-xs text-stone-400">Value</dt><dd className="text-lg font-semibold">{money(holdingValue(row))}</dd></div>
          <div><dt className="text-xs text-stone-400">Cost</dt><dd>{money(holdingCost(row))}</dd></div>
          <div><dt className="text-xs text-stone-400">Gain / loss</dt>
            <dd className={holdingValue(row) - holdingCost(row) >= 0 ? 'text-emerald-600' : 'text-red-500'}>{money(holdingValue(row) - holdingCost(row))}</dd></div>
          {num(row.unvested_quantity) > 0 && <div className="col-span-3 text-xs text-stone-500">Unvested: {num(row.unvested_quantity)} units ≈ {money(unvestedValue(row))} (not in net worth)</div>}
        </dl>
      )}
      {photo && row[photo.name] != null && <PhotoView path={str(row[photo.name])} alt={`Photo for ${titleText}`} />}
      {long.map((f) => <p key={f.name} className="mt-2 whitespace-pre-wrap text-sm text-stone-700">{str(row[f.name])}</p>)}

      {progress && (
        <div className="mt-3">
          <div className="h-2 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-valuenow={num(row[progress.name])} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-rose-500" style={{ width: `${num(row[progress.name])}%` }} />
          </div>
          <p className="mt-1 text-xs text-stone-500">{num(row[progress.name])}% complete</p>
        </div>
      )}

      {module.key === 'habits' && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center gap-1" aria-label="Last 7 days">
            {last7.map((d) => <span key={d} title={d} className={`h-3 w-6 rounded ${checks.includes(d) ? 'bg-emerald-500' : 'bg-stone-200'}`} />)}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant={doneToday ? 'soft' : 'primary'}
              onClick={() => onPatch({ checkins: doneToday ? checks.filter((d) => d !== todayIso()) : [...checks, todayIso()] })}
            >
              <CalendarCheck className="h-4 w-4" /> {doneToday ? 'Undo today' : 'Check in today'}
            </Button>
            <span className="inline-flex items-center gap-1 text-sm text-stone-600"><Flame className="h-4 w-4 text-orange-500" />{streak(checks)}-day streak</span>
            <span className="text-sm text-stone-500">{last7.filter((d) => checks.includes(d)).length}/{num(row.target_per_week)} this week</span>
          </div>
        </div>
      )}
      {module.key === 'tasks' && row.status !== 'done' && (
        <Button variant="soft" className="mt-3" onClick={() => onPatch({ status: 'done' })}><Check className="h-4 w-4" /> Mark done</Button>
      )}
      {module.key === 'goals' && row.status !== 'done' && num(row.progress) < 100 && (
        <div className="mt-3 flex gap-2">
          <Button variant="soft" onClick={() => onPatch({ progress: Math.min(100, num(row.progress) + 10) })}>+10%</Button>
          <Button variant="ghost" onClick={() => onPatch({ progress: 100, status: 'done' })}>Complete</Button>
        </div>
      )}
    </article>
  )
}
