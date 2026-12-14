import { useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { backend } from '../data'
import { useAuth } from '../auth/AuthContext'
import type { ModuleDef } from '../data/modules'
import type { RecordRow, Values } from '../data/types'
import { inScope, SCOPES, str, type Scope } from '../lib/analytics'
import { useRecords } from '../lib/useRecords'
import { ModuleCharts } from '../components/charts'
import { RecordCard } from '../components/RecordCard'
import { RecordForm } from '../components/RecordForm'
import { Button, EmptyState, ErrorState, inputCls, Modal, Spinner, useToast } from '../components/ui'

interface Props {
  module: ModuleDef
  /** render as a sub-section (h2) inside a section page */
  embedded?: boolean
  heading?: string
  blurb?: string
  /** pre-filter rows, e.g. only upcoming trips in Life Aims */
  rowFilter?: (r: RecordRow) => boolean
  /** field defaults for new records */
  defaults?: Values
  /** fixes the visibility scope (My Space = mine, Our Space = shared) and hides the selector */
  lockedScope?: Scope
  defaultVisibility?: 'private' | 'shared'
  hideCharts?: boolean
}

export function ModulePage({ module, embedded, heading, blurb, rowFilter, defaults, lockedScope, defaultVisibility, hideCharts }: Props) {
  const { session, nameOf } = useAuth()
  const toast = useToast()
  const me = session!.user.id
  const { rows, loading, error, reload, create, update, remove } = useRecords(module.table)

  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<Scope>(lockedScope ?? 'all')
  const [filter, setFilter] = useState('')
  const [editing, setEditing] = useState<RecordRow | 'new' | null>(null)
  const [deleting, setDeleting] = useState<RecordRow | null>(null)

  const filterDef = module.fields.find((f) => f.name === module.filterField)
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = rows.filter((r) => {
      if (rowFilter && !rowFilter(r)) return false
      if (!inScope(r, lockedScope ?? scope, me)) return false
      if (filter && r[module.filterField!] !== filter) return false
      if (q && !module.fields.some((f) => str(r[f.name]).toLowerCase().includes(q))) return false
      return true
    })
    const df = module.dateField
    return out.sort((a, b) => (df ? str(b[df]).localeCompare(str(a[df])) : 0) || str(b.created_at).localeCompare(str(a.created_at)))
  }, [rows, query, scope, filter, me, module, rowFilter, lockedScope])

  async function save(values: Values) {
    if (editing === 'new') { await create(values); toast('ok', `${cap(module.singular)} created`) }
    else if (editing) {
      await update(editing.id, values)
      const old = editing.photo_path
      if (old && 'photo_path' in values && values.photo_path !== old) void backend.removePhoto(String(old)).catch(() => {})
      toast('ok', `${cap(module.singular)} updated`)
    }
    setEditing(null)
  }
  async function patch(row: RecordRow, values: Values) {
    try { await update(row.id, values) } catch (e) { toast('err', (e as Error).message) }
  }
  async function confirmDelete() {
    if (!deleting) return
    try {
      await remove(deleting.id)
      if (deleting.photo_path) void backend.removePhoto(String(deleting.photo_path)).catch(() => {})
      toast('ok', `${cap(module.singular)} deleted`)
    } catch (e) { toast('err', (e as Error).message) }
    setDeleting(null)
  }

  const Icon = module.icon
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {embedded
            ? <h2 className="flex items-center gap-2 text-lg font-semibold"><Icon className="h-5 w-5 text-rose-600" />{heading ?? module.label}</h2>
            : <h1 className="flex items-center gap-2 text-2xl font-bold"><Icon className="h-6 w-6 text-rose-600" />{heading ?? module.label}</h1>}
          <p className="text-sm text-stone-500">{blurb ?? module.blurb}</p>
        </div>
        <Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> New {module.singular}</Button>
      </header>

      {loading ? <Spinner /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          {!hideCharts && <ModuleCharts moduleKey={module.key} rows={visible} />}

          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
              <input aria-label={`Search ${module.label}`} placeholder="Search…" className={`${inputCls} pl-9`} value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            {!lockedScope && <select aria-label="Visibility scope" className={`${inputCls} !w-auto`} value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
              {SCOPES.map((s) => <option key={s.value} value={s.value}>{s.value === 'partner' ? `${otherName(session!, me)}'s shared` : s.label}</option>)}
            </select>}
            {filterDef && (
              <select aria-label={`Filter by ${filterDef.label}`} className={`${inputCls} !w-auto`} value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="">All {filterDef.label.toLowerCase()}</option>
                {filterDef.options!.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            )}
          </div>

          {visible.length === 0 ? (
            rows.length === 0
              ? <EmptyState title={`No ${module.label.toLowerCase()} yet`} hint={module.blurb} action={<Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Add your first {module.singular}</Button>} />
              : <EmptyState title="Nothing matches your filters" hint="Try clearing the search or changing the scope." />
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {visible.map((r) => (
                <RecordCard
                  key={r.id} module={module} row={r}
                  ownerName={r.owner_id === me ? 'You' : nameOf(r.owner_id)}
                  isOwner={r.owner_id === me}
                  onEdit={() => setEditing(r)} onDelete={() => setDeleting(r)} onPatch={(v) => patch(r, v)}
                />
              ))}
            </div>
          )}
        </>
      )}

      {editing && (
        <Modal title={editing === 'new' ? `New ${module.singular}` : `Edit ${module.singular}`} onClose={() => setEditing(null)}>
          <RecordForm
            fields={module.fields}
            initial={editing === 'new' ? undefined : editing}
            defaults={defaults}
            defaultVisibility={defaultVisibility}
            canChangeVisibility={editing === 'new' || editing.owner_id === me}
            onSubmit={save} onCancel={() => setEditing(null)}
            submitLabel={editing === 'new' ? 'Create' : 'Save changes'}
          />
        </Modal>
      )}
      {deleting && (
        <Modal title={`Delete ${module.singular}?`} onClose={() => setDeleting(null)}>
          <p className="mb-4 text-sm text-stone-600">This can’t be undone.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="danger" onClick={confirmDelete}>Delete</Button>
          </div>
        </Modal>
      )}
    </div>
  )
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
function otherName(s: { household: { members: { id: string; displayName: string }[] } | null }, me: string) {
  return s.household?.members.find((m) => m.id !== me)?.displayName ?? 'Partner'
}
