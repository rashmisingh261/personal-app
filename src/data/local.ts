import type { Backend, Household, RecordRow, Session, Table, Values } from './types'
import { applyUpdate, canDelete, canRead, canWrite } from './access'

/**
 * Local development backend (browser storage). Used only when Supabase env vars are absent.
 * Passwords are stored in plain text on purpose: this is throwaway dev data, never used in production.
 */
interface LocalUser { id: string; email: string; password: string; displayName: string; householdId: string | null }
interface LocalDb {
  users: LocalUser[]
  households: { id: string; name: string; inviteCode: string }[]
  tables: Partial<Record<Table, RecordRow[]>>
}
const DB_KEY = 'lifeos.local.db.v1'
const PHOTO_PREFIX = 'lifeos.local.photo.'
const SESSION_KEY = 'lifeos.local.session.v1'
const uid = () => crypto.randomUUID()

function seed(): LocalDb {
  const hid = uid()
  return {
    users: [
      { id: uid(), email: 'rashmi@example.com', password: 'demo1234', displayName: 'Rashmi', householdId: hid },
      { id: uid(), email: 'harsh@example.com', password: 'demo1234', displayName: 'Harsh', householdId: hid },
    ],
    households: [{ id: hid, name: 'Rashmi & Harsh', inviteCode: 'localdemo1' }],
    tables: {},
  }
}
function load(): LocalDb {
  const raw = localStorage.getItem(DB_KEY)
  if (raw) {
    try { return JSON.parse(raw) as LocalDb } catch { /* fall through to reseed */ }
  }
  const db = seed()
  save(db)
  return db
}
const save = (db: LocalDb) => localStorage.setItem(DB_KEY, JSON.stringify(db))

export function createLocalBackend(): Backend {
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach((l) => l())

  const currentUser = (db: LocalDb) => {
    const id = localStorage.getItem(SESSION_KEY)
    return db.users.find((u) => u.id === id) ?? null
  }
  const mustUser = (db: LocalDb) => {
    const u = currentUser(db)
    if (!u) throw new Error('Not signed in')
    return u
  }
  const householdOf = (db: LocalDb, hid: string | null): Household | null => {
    const h = db.households.find((x) => x.id === hid)
    if (!h) return null
    return {
      id: h.id, name: h.name, inviteCode: h.inviteCode,
      members: db.users.filter((u) => u.householdId === h.id).map((u) => ({ id: u.id, displayName: u.displayName })),
    }
  }

  return {
    kind: 'local',
    async getSession(): Promise<Session | null> {
      const db = load()
      const u = currentUser(db)
      if (!u) return null
      return { user: { id: u.id, email: u.email, displayName: u.displayName }, household: householdOf(db, u.householdId) }
    },
    onAuthChange(cb) { listeners.add(cb); return () => { listeners.delete(cb) } },
    async signIn(email, password) {
      const db = load()
      const u = db.users.find((x) => x.email === email.trim().toLowerCase())
      if (!u || u.password !== password) throw new Error('Invalid email or password')
      localStorage.setItem(SESSION_KEY, u.id)
      notify()
    },
    async signUp(email, password, displayName) {
      const db = load()
      const e = email.trim().toLowerCase()
      if (db.users.some((x) => x.email === e)) throw new Error('That email is already registered')
      if (password.length < 6) throw new Error('Password must be at least 6 characters')
      const u: LocalUser = { id: uid(), email: e, password, displayName: displayName.trim() || e.split('@')[0], householdId: null }
      db.users.push(u)
      save(db)
      localStorage.setItem(SESSION_KEY, u.id)
      notify()
      return { needsConfirmation: false }
    },
    async signOut() { localStorage.removeItem(SESSION_KEY); notify() },
    async createHousehold(name) {
      const db = load(); const u = mustUser(db)
      if (u.householdId) throw new Error('Already in a household')
      const h = { id: uid(), name: name.trim() || 'Our household', inviteCode: uid().replace(/-/g, '').slice(0, 10) }
      db.households.push(h); u.householdId = h.id; save(db); notify()
    },
    async joinHousehold(code) {
      const db = load(); const u = mustUser(db)
      if (u.householdId) throw new Error('Already in a household')
      const h = db.households.find((x) => x.inviteCode === code.trim().toLowerCase())
      if (!h) throw new Error('Invalid invite code')
      if (db.users.filter((x) => x.householdId === h.id).length >= 2) throw new Error('Household is full')
      u.householdId = h.id; save(db); notify()
    },
    async list(table) {
      const db = load(); const u = mustUser(db)
      return (db.tables[table] ?? []).filter((r) => canRead(r, u.id, u.householdId))
    },
    async insert(table, values) {
      const db = load(); const u = mustUser(db)
      if (!u.householdId) throw new Error('Join or create a household first')
      const now = new Date().toISOString()
      const row = {
        ...values,
        id: uid(), owner_id: u.id, household_id: u.householdId,
        visibility: values.visibility === 'shared' ? 'shared' : 'private',
        created_at: now, updated_at: now,
      } as RecordRow
      if (table === 'habits' && !row.checkins) row.checkins = []
      ;(db.tables[table] ??= []).push(row)
      save(db)
      return row
    },
    async update(table, id, values: Values) {
      const db = load(); const u = mustUser(db)
      const rows = db.tables[table] ?? []
      const i = rows.findIndex((r) => r.id === id)
      // A row the caller cannot see is indistinguishable from a missing one (like RLS).
      if (i < 0 || !canRead(rows[i], u.id, u.householdId) || !canWrite(rows[i], u.id, u.householdId)) throw new Error('Not found or not allowed')
      rows[i] = applyUpdate(rows[i], values, u.id)
      save(db)
      return rows[i]
    },
    async uploadPhoto(file) {
      const db = load(); const u = mustUser(db)
      const path = `${u.id}/${uid()}.jpg`
      const data = await new Promise<string>((res, rej) => {
        const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(file)
      })
      try { localStorage.setItem(PHOTO_PREFIX + path, data) } catch { throw new Error('Browser storage is full') }
      return path
    },
    async photoUrl(path) {
      const db = load(); const u = mustUser(db)
      const owner = path.split('/')[0]
      const shared = Object.values(db.tables).some((rows) => (rows ?? []).some((r) => r.photo_path === path && canRead(r, u.id, u.householdId)))
      if (owner !== u.id && !shared) throw new Error('Not allowed')
      const data = localStorage.getItem(PHOTO_PREFIX + path)
      if (!data) throw new Error('Photo not found')
      return data
    },
    async removePhoto(path) {
      const u = mustUser(load())
      if (path.split('/')[0] === u.id) localStorage.removeItem(PHOTO_PREFIX + path)
    },
    async remove(table, id) {
      const db = load(); const u = mustUser(db)
      const rows = db.tables[table] ?? []
      const row = rows.find((r) => r.id === id)
      if (!row || !canRead(row, u.id, u.householdId) || !canDelete(row, u.id)) throw new Error('Not found or not allowed')
      db.tables[table] = rows.filter((r) => r.id !== id)
      save(db)
    },
  }
}
