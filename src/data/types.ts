export type Visibility = 'private' | 'shared'

export interface BaseRecord {
  id: string
  owner_id: string
  household_id: string
  /** absent on child records (payments, entries): they follow their parent's visibility */
  visibility?: Visibility
  created_at: string
  updated_at: string
}
export type RecordRow = BaseRecord & { [field: string]: unknown }
export type Values = Record<string, unknown>

export interface User {
  id: string
  email: string
  displayName: string
}
export interface Member {
  id: string
  displayName: string
}
export interface Household {
  id: string
  name: string
  inviteCode: string
  members: Member[]
}
export interface Session {
  user: User
  household: Household | null
}

export const TABLES = [
  'goals',
  'transactions',
  'health_logs',
  'habits',
  'tasks',
  'trips',
  'journal_entries',
  'accounts',
  'holdings',
  'liabilities',
  'net_worth_snapshots',
  'career_items',
  'hobbies',
  'notes',
  'loans',
  'loan_payments',
  'credit_cards',
  'card_transactions',
  'card_payments',
  'savings_goals',
  'savings_entries',
] as const
export type Table = (typeof TABLES)[number]

/** Everything the UI needs from a backend. Implemented by Supabase (prod) and localStorage (dev). */
export interface Backend {
  readonly kind: 'supabase' | 'local'
  getSession(): Promise<Session | null>
  onAuthChange(cb: () => void): () => void
  signIn(email: string, password: string): Promise<void>
  signUp(email: string, password: string, displayName: string): Promise<{ needsConfirmation: boolean }>
  signOut(): Promise<void>
  createHousehold(name: string): Promise<void>
  joinHousehold(code: string): Promise<void>
  list(table: Table): Promise<RecordRow[]>
  insert(table: Table, values: Values): Promise<RecordRow>
  update(table: Table, id: string, values: Values): Promise<RecordRow>
  remove(table: Table, id: string): Promise<void>
  /** Uploads an image to private storage; returns its storage path. */
  uploadPhoto(file: Blob): Promise<string>
  /** Short-lived URL for displaying a private photo. */
  photoUrl(path: string): Promise<string>
  removePhoto(path: string): Promise<void>
}
