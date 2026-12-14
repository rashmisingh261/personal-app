import { useState, type FormEvent } from 'react'
import { backend } from '../data'
import type { Field } from '../data/modules'
import type { RecordRow, Values, Visibility } from '../data/types'
import { pretty } from '../lib/analytics'
import { prepareImage } from '../lib/image'
import { Button, inputCls } from './ui'

export function RecordForm({
  fields, initial, defaults, defaultVisibility = 'private', canChangeVisibility, hideVisibility, onSubmit, onCancel, submitLabel,
}: {
  fields: Field[]
  initial?: RecordRow
  /** overrides field defaults when creating (e.g. a trip created in Memories starts as "done") */
  defaults?: Values
  defaultVisibility?: Visibility
  canChangeVisibility: boolean
  /** child records (payments, entries) follow their parent's visibility */
  hideVisibility?: boolean
  onSubmit: (v: Values) => Promise<void>
  onCancel: () => void
  submitLabel: string
}) {
  const [values, setValues] = useState<Values>(() => {
    const v: Values = {}
    for (const f of fields) v[f.name] = initial ? (initial[f.name] ?? '') : (defaults?.[f.name] ?? f.default ?? '')
    return v
  })
  const [visibility, setVisibility] = useState<Visibility>(initial?.visibility ?? defaultVisibility)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoRemoved, setPhotoRemoved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [touched, setTouched] = useState<Set<string>>(() => new Set(initial ? fields.map((f) => f.name) : []))
  const set = (name: string, v: unknown) => {
    setTouched((t) => new Set(t).add(name))
    setValues((s) => {
      const next = { ...s, [name]: v }
      // auto-fill dependent fields the user hasn't edited yet
      for (const f of fields) if (f.syncFrom?.field === name && !touched.has(f.name)) next[f.name] = f.syncFrom.fn(v) ?? ''
      return next
    })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const out: Values = {}
    for (const f of fields) {
      const raw = values[f.name]
      const empty = raw === '' || raw == null
      if (f.type === 'photo') continue
      if (f.type === 'checkbox') { out[f.name] = raw === true; continue }
      if (f.required && empty) return setError(`${f.label} is required`)
      if (empty && f.nullable) { out[f.name] = null; continue }
      if (f.type === 'number') {
        if (empty) { out[f.name] = f.min != null && f.required ? f.min : (f.default ?? null); continue }
        const n = Number(raw)
        if (!Number.isFinite(n)) return setError(`${f.label} must be a number`)
        if (f.min != null && n < f.min) return setError(`${f.label} must be at least ${f.min}`)
        if (f.max != null && n > f.max) return setError(`${f.label} must be at most ${f.max}`)
        out[f.name] = n
      } else if (f.type === 'date') {
        out[f.name] = empty ? null : raw
      } else {
        out[f.name] = typeof raw === 'string' ? raw.trim() : raw
      }
    }
    if (out.start_date && out.end_date && String(out.end_date) < String(out.start_date)) return setError('End date must be after the start date')
    if (canChangeVisibility) out.visibility = visibility

    setBusy(true)
    let uploaded: string | null = null
    try {
      const photoField = fields.find((f) => f.type === 'photo')
      if (photoField) {
        if (photoFile) {
          uploaded = await backend.uploadPhoto(await prepareImage(photoFile))
          out[photoField.name] = uploaded
        } else if (photoRemoved) out[photoField.name] = null
      }
      await onSubmit(out)
    } catch (err) {
      if (uploaded) void backend.removePhoto(uploaded).catch(() => {}) // don't leave an orphan if the save failed
      setError((err as Error).message); setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      {fields.map((f) => (
        <label key={f.name} className="block text-sm">
          {f.type === 'checkbox' ? (
            <span className="flex min-h-10 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={values[f.name] === true} onChange={(e) => set(f.name, e.target.checked)} /><span className="font-medium text-stone-700">{f.label}</span></span>
          ) : <span className="mb-1 block font-medium text-stone-700">{f.label}{f.required && <span className="text-rose-600"> *</span>}</span>}
          {f.type === 'textarea' ? (
            <textarea className={inputCls} rows={4} value={String(values[f.name] ?? '')} onChange={(e) => set(f.name, e.target.value)} />
          ) : f.type === 'select' ? (
            <select className={inputCls} value={String(values[f.name] ?? '')} onChange={(e) => set(f.name, e.target.value)}>
              {f.options!.map((o) => <option key={o} value={o}>{f.optionLabels?.[o] ?? (o === '' ? '— none —' : pretty(o))}</option>)}
            </select>
          ) : f.type === 'photo' ? (
            <div className="space-y-2">
              <input
                type="file" accept="image/*" className={inputCls}
                onChange={(e) => { setPhotoFile(e.target.files?.[0] ?? null); setPhotoRemoved(false) }}
              />
              {(initial?.[f.name] != null && !photoRemoved && !photoFile) && (
                <p className="text-xs text-stone-500">A photo is attached.{' '}
                  <button type="button" className="text-rose-600 underline" onClick={() => setPhotoRemoved(true)}>Remove it</button></p>
              )}
              {photoRemoved && <p className="text-xs text-amber-500">The photo will be removed when you save.</p>}
              <p className="text-xs text-stone-500">Stored privately. Resized automatically (max 5&nbsp;MB).</p>
            </div>
          ) : f.type === 'checkbox' ? null : (
            <input
              className={inputCls}
              type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
              inputMode={f.type === 'number' ? 'decimal' : undefined}
              min={f.min} max={f.max} step={f.step ?? (f.type === 'number' ? 'any' : undefined)}
              value={String(values[f.name] ?? '')}
              onChange={(e) => set(f.name, e.target.value)}
            />
          )}
          {f.help && <span className="mt-1 block text-xs text-stone-500">{f.help}</span>}
        </label>
      ))}

      {!hideVisibility && <fieldset className="rounded-lg bg-stone-50 p-3 text-sm" disabled={!canChangeVisibility}>
        <legend className="px-1 font-medium text-stone-700">Who can see this?</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {(['private', 'shared'] as const).map((v) => (
            <label key={v} className="flex min-h-10 items-center gap-2">
              <input type="radio" name="visibility" value={v} checked={visibility === v} onChange={() => setVisibility(v)} className="h-5 w-5" />
              {v === 'private' ? 'Just me' : 'Shared with partner'}
            </label>
          ))}
        </div>
        {!canChangeVisibility && <p className="mt-1 text-xs text-stone-500">Only the owner can change visibility.</p>}
      </fieldset>}

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={busy}>{busy ? 'Saving…' : submitLabel}</Button>
      </div>
    </form>
  )
}
