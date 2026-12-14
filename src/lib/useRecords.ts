import { useCallback, useEffect, useState } from 'react'
import { backend } from '../data'
import type { RecordRow, Table, Values } from '../data/types'

export function useRecords(table: Table) {
  const [rows, setRows] = useState<RecordRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true); setError(null)
    try { setRows(await backend.list(table)) } catch (e) { setError((e as Error).message) } finally { setLoading(false) }
  }, [table])

  useEffect(() => { void reload() }, [reload])

  // Pick up changes made on another device (or by your partner) when you come back to this tab/app.
  useEffect(() => {
    const quiet = () => { if (document.visibilityState === 'visible') backend.list(table).then(setRows).catch(() => {}) }
    document.addEventListener('visibilitychange', quiet)
    window.addEventListener('online', quiet)
    return () => { document.removeEventListener('visibilitychange', quiet); window.removeEventListener('online', quiet) }
  }, [table])

  const create = useCallback(async (values: Values) => {
    const row = await backend.insert(table, values)
    setRows((r) => [row, ...r])
    return row
  }, [table])
  const update = useCallback(async (id: string, values: Values) => {
    const row = await backend.update(table, id, values)
    setRows((r) => r.map((x) => (x.id === id ? row : x)))
    return row
  }, [table])
  const remove = useCallback(async (id: string) => {
    await backend.remove(table, id)
    setRows((r) => r.filter((x) => x.id !== id))
  }, [table])

  return { rows, loading, error, reload, create, update, remove }
}
