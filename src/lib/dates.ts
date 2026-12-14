/** Timezone-safe ISO date (YYYY-MM-DD) arithmetic. All maths is done in UTC so DST never shifts a day. */
const toUtc = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) }
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const daysInMonth = (y: number, m1: number) => new Date(Date.UTC(y, m1, 0)).getUTCDate()

export function addDays(iso: string, n: number) { return fromUtc(toUtc(iso) + n * 86_400_000) }
export const daysBetween = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / 86_400_000)

/** Same calendar month shifted by n months, on `day` (clamped to the month length, e.g. 31 -> 30 / 28). */
export function addMonthsOnDay(iso: string, n: number, day: number) {
  const [y, m] = iso.split('-').map(Number)
  const t = y * 12 + (m - 1) + n
  const yy = Math.floor(t / 12), mm = (t % 12) + 1
  return `${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(day, daysInMonth(yy, mm))).padStart(2, '0')}`
}
export const monthOf = (iso: string) => iso.slice(0, 7)                      // YYYY-MM
export const firstOfMonth = (iso: string) => `${iso.slice(0, 7)}-01`
export const addMonths = (monthIso: string, n: number) => addMonthsOnDay(firstOfMonth(monthIso), n, 1)
export const monthEnd = (monthIso: string) => { const [y, m] = monthIso.split('-').map(Number); return `${y}-${String(m).padStart(2, '0')}-${String(daysInMonth(y, m)).padStart(2, '0')}` }
export const monthLabel = (monthIso: string, long = false) =>
  new Date(toUtc(firstOfMonth(monthIso))).toLocaleDateString(undefined, { month: long ? 'long' : 'short', year: 'numeric', timeZone: 'UTC' })
export const dateLabel = (iso: string | null | undefined) =>
  iso ? new Date(toUtc(iso)).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—'
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export const EPS = 0.005
