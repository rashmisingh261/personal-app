import { useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowLeft } from 'lucide-react'
import type { Field } from '../data/modules'
import type { RecordRow, Values, Visibility } from '../data/types'
import { RecordForm } from './RecordForm'
import { Button, Modal, useToast } from './ui'

export function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad' | 'warn' }) {
  const color = tone === 'good' ? 'text-emerald-500' : tone === 'bad' ? 'text-red-500' : tone === 'warn' ? 'text-amber-500' : ''
  return (
    <div className="min-w-0 rounded-xl border border-stone-200 bg-white p-3 shadow-sm sm:p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</p>
      <p className={`mt-1 truncate text-xl font-bold tabular-nums sm:text-2xl ${color}`}>{value}</p>
      {sub && <p className="text-xs text-stone-500">{sub}</p>}
    </div>
  )
}

const PILL: Record<string, string> = {
  paid: 'bg-emerald-100 text-emerald-800', generated: 'bg-sky-100 text-sky-800', partial: 'bg-amber-100 text-amber-800',
  overdue: 'bg-rose-100 text-rose-800', pending: 'bg-stone-200 text-stone-700', unbilled: 'bg-stone-200 text-stone-700',
  active: 'bg-sky-100 text-sky-800', closed: 'bg-stone-200 text-stone-700',
}
const PILL_LABEL: Record<string, string> = { partial: 'Partially paid', generated: 'Generated', unbilled: 'Unbilled', pending: 'Pending', paid: 'Paid', overdue: 'Overdue', active: 'Active', closed: 'Closed' }
export const StatusPill = ({ status }: { status: string }) => (
  <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${PILL[status] ?? PILL.pending}`}>{PILL_LABEL[status] ?? status}</span>
)

export function Progress({ pct, label, tone = 'rose' }: { pct: number; label: string; tone?: 'rose' | 'emerald' | 'amber' | 'red' }) {
  const bar = { rose: 'bg-rose-500', emerald: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-red-500' }[tone]
  const v = Math.max(0, Math.min(100, pct))
  return (
    <div className="h-2 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-label={label} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${bar}`} style={{ width: `${v}%` }} />
    </div>
  )
}

export function Notice({ tone = 'warn', children }: { tone?: 'warn' | 'bad'; children: ReactNode }) {
  return (
    <div role="status" className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${tone === 'bad' ? 'border-red-300 bg-red-50 text-red-800' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <div>{children}</div>
    </div>
  )
}

export const BackButton = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <Button variant="ghost" onClick={onClick} className="-ml-2"><ArrowLeft className="h-4 w-4" /> {children}</Button>
)

interface Hook { create: (v: Values) => Promise<RecordRow>; update: (id: string, v: Values) => Promise<RecordRow>; remove: (id: string) => Promise<void> }
interface DialogOpts {
  singular: string
  fields: Field[] | ((editing: RecordRow | null) => Field[])
  hook: Hook
  me: string
  /** merged into every created record (e.g. the parent id) */
  fixed?: Values
  /** child records follow their parent's visibility */
  child?: boolean
  defaultVisibility?: Visibility
  /** throw to reject; runs before saving */
  validate?: (values: Values, editing: RecordRow | null) => void
  /** values for the form when creating */
  defaults?: Values
  /** called with the saved values before they are sent (e.g. map 'opening' -> null) */
  transform?: (values: Values) => Values
}

/** Create / edit / delete dialogs for one kind of record, so each screen only declares fields and rules. */
export function useRecordDialogs(o: DialogOpts) {
  const toast = useToast()
  const [editing, setEditing] = useState<RecordRow | 'new' | null>(null)
  const [newDefaults, setNewDefaults] = useState<Values | undefined>()
  const [deleting, setDeleting] = useState<RecordRow | null>(null)
  const cap = o.singular[0].toUpperCase() + o.singular.slice(1)

  async function save(values: Values) {
    const v = o.transform ? o.transform(values) : values
    o.validate?.(v, editing === 'new' ? null : editing)
    if (editing === 'new') { await o.hook.create({ ...v, ...o.fixed }); toast('ok', `${cap} saved`) }
    else if (editing) { await o.hook.update(editing.id, v); toast('ok', `${cap} updated`) }
    setEditing(null)
  }
  async function confirmDelete() {
    if (!deleting) return
    try { await o.hook.remove(deleting.id); toast('ok', `${cap} deleted`) } catch (e) { toast('err', (e as Error).message) }
    setDeleting(null)
  }
  const current = editing && editing !== 'new' ? editing : null
  const dialogs = (
    <>
      {editing && (
        <Modal title={editing === 'new' ? `Add ${o.singular}` : `Edit ${o.singular}`} onClose={() => setEditing(null)}>
          <RecordForm
            key={editing === 'new' ? 'new' : editing.id}
            fields={typeof o.fields === 'function' ? o.fields(current) : o.fields}
            initial={current ?? undefined}
            defaults={{ ...o.defaults, ...newDefaults }}
            defaultVisibility={o.defaultVisibility}
            hideVisibility={o.child}
            canChangeVisibility={editing === 'new' || (current?.owner_id === o.me)}
            onSubmit={save} onCancel={() => setEditing(null)}
            submitLabel={editing === 'new' ? 'Save' : 'Save changes'}
          />
        </Modal>
      )}
      {deleting && (
        <Modal title={`Delete ${o.singular}?`} onClose={() => setDeleting(null)}>
          <p className="mb-4 text-sm text-stone-600">This can’t be undone. Everything calculated from it will be recalculated.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="danger" onClick={confirmDelete}>Delete</Button>
          </div>
        </Modal>
      )}
    </>
  )
  return {
    openNew: (defaults?: Values) => { setNewDefaults(defaults); setEditing('new') },
    openEdit: (row: RecordRow) => setEditing(row),
    askDelete: (row: RecordRow) => setDeleting(row),
    dialogs,
  }
}
