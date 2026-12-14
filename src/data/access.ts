import type { RecordRow, Values, Visibility } from './types'

/** Mirrors the Postgres RLS rules so the local backend behaves identically to production. */
export function canRead(row: RecordRow, userId: string, householdId: string | null): boolean {
  return row.owner_id === userId || (row.visibility === 'shared' && row.household_id === householdId)
}
export const canWrite = canRead
export const canDelete = (row: RecordRow, userId: string) => row.owner_id === userId

export function applyUpdate(row: RecordRow, values: Values, userId: string): RecordRow {
  const next = { ...row, ...values } as RecordRow
  // ownership is immutable
  next.owner_id = row.owner_id
  next.household_id = row.household_id
  next.id = row.id
  next.created_at = row.created_at
  if (next.visibility !== row.visibility && userId !== row.owner_id) {
    throw new Error('Only the owner can change visibility')
  }
  if (next.visibility !== 'private' && next.visibility !== 'shared') {
    next.visibility = row.visibility as Visibility
  }
  next.updated_at = new Date().toISOString()
  return next
}
