import type { RecordRow } from '../data/types'

export type Scope = 'all' | 'mine' | 'shared' | 'partner'
export const SCOPES: { value: Scope; label: string }[] = [
  { value: 'all', label: 'Everything I can see' },
  { value: 'mine', label: 'Mine' },
  { value: 'shared', label: 'Shared' },
  { value: 'partner', label: "Partner's shared" },
]

export function inScope(row: RecordRow, scope: Scope, userId: string): boolean {
  switch (scope) {
    case 'mine': return row.owner_id === userId
    case 'shared': return row.visibility === 'shared'
    case 'partner': return row.owner_id !== userId
    default: return true
  }
}

export const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0)
export const str = (v: unknown) => (v == null ? '' : String(v))
// Display currency is a per-device preference (no conversion is ever performed).
export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'SGD', 'AED'] as const
const CUR_KEY = 'lifeos.currency'
export const getCurrency = () => (typeof localStorage !== 'undefined' && localStorage.getItem(CUR_KEY)) || 'INR'
export const setCurrency = (c: string) => localStorage.setItem(CUR_KEY, c)
export const money = (n: number) =>
  n.toLocaleString(getCurrency() === 'INR' ? 'en-IN' : undefined, { style: 'currency', currency: getCurrency(), maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2 })
export const pretty = (v: unknown) => str(v).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

export const isoDay = (d: Date) => {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}
export const todayIso = () => isoDay(new Date())
export const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return isoDay(d) }

/** Consecutive-day streak ending today (or yesterday if today isn't checked yet). */
export function streak(checkins: string[], today = new Date()): number {
  const set = new Set(checkins)
  const d = new Date(today)
  if (!set.has(isoDay(d))) d.setDate(d.getDate() - 1)
  let n = 0
  while (set.has(isoDay(d))) { n++; d.setDate(d.getDate() - 1) }
  return n
}

export const checkinsOf = (row: RecordRow): string[] => (Array.isArray(row.checkins) ? (row.checkins as string[]) : [])

export function groupSum<T>(items: T[], key: (t: T) => string, val: (t: T) => number) {
  const m = new Map<string, number>()
  for (const i of items) m.set(key(i), (m.get(key(i)) ?? 0) + val(i))
  return [...m.entries()].map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))
}

export function monthKey(iso: string) { return iso.slice(0, 7) }
