import {
  Target, Wallet, HeartPulse, Repeat, ListChecks, Plane, BookHeart, GraduationCap, Palette, StickyNote,
  Landmark, LineChart, CreditCard, type LucideIcon,
} from 'lucide-react'
import type { Table } from './types'

export type FieldType = 'text' | 'textarea' | 'number' | 'date' | 'select' | 'photo' | 'checkbox'
export interface Field {
  name: string
  label: string
  type: FieldType
  options?: string[]
  required?: boolean
  min?: number
  max?: number
  step?: number
  default?: unknown
  /** small hint under the input */
  help?: string
  /** display text for select option values (defaults to a prettified value) */
  optionLabels?: Record<string, string>
  /** empty select / date / number is saved as null */
  nullable?: boolean
  /** auto-fill from another field until the user edits this one */
  syncFrom?: { field: string; fn: (value: unknown) => unknown }
  /** how the field renders on the record card */
  display?: 'title' | 'badge' | 'progress' | 'money' | 'long' | 'photo'
}
export interface ModuleDef {
  key: string
  table: Table
  label: string
  singular: string
  blurb: string
  icon: LucideIcon
  fields: Field[]
  /** select field exposed as a filter dropdown */
  filterField?: string
  /** field used for newest-first ordering */
  dateField?: string
}

const today = () => new Date().toISOString().slice(0, 10)

export const MODULES: ModuleDef[] = [
  {
    key: 'goals', table: 'goals', label: 'Goals', singular: 'goal', icon: Target,
    blurb: 'Dreams and targets, solo or together.',
    filterField: 'status', dateField: 'target_date',
    fields: [
      { name: 'title', label: 'Title', type: 'text', required: true, display: 'title' },
      { name: 'description', label: 'Description', type: 'textarea', default: '', display: 'long' },
      { name: 'category', label: 'Category', type: 'select', default: 'Personal',
        options: ['Personal', 'Career', 'Health', 'Finance', 'Relationship', 'Learning', 'Home', 'Travel'] },
      { name: 'status', label: 'Status', type: 'select', default: 'active', options: ['active', 'paused', 'done'], display: 'badge' },
      { name: 'target_date', label: 'Target date', type: 'date' },
      { name: 'progress', label: 'Progress (%)', type: 'number', min: 0, max: 100, step: 1, default: 0, display: 'progress' },
    ],
  },
  {
    key: 'finance', table: 'transactions', label: 'Cash flow', singular: 'transaction', icon: Wallet,
    blurb: 'Income and spending. Transfers into savings or investments are not counted as spending.',
    filterField: 'kind', dateField: 'occurred_on',
    fields: [
      { name: 'kind', label: 'Type', type: 'select', default: 'expense', options: ['expense', 'income'], display: 'badge' },
      { name: 'amount', label: 'Amount', type: 'number', min: 0, step: 0.01, required: true, display: 'money' },
      { name: 'category', label: 'Category', type: 'select', default: 'Groceries',
        options: ['Salary', 'Additional income', 'Other earnings', 'Rent', 'Groceries', 'Utilities', 'Shopping', 'Food delivery', 'Dining', 'Transport', 'Travel', 'Subscriptions', 'Fun', 'Health',
          'Other', 'Investment: SIP / mutual fund', 'Investment: stocks', 'Investment: other'],
        help: 'Loan EMIs, credit-card bills and savings goals are tracked in their own tabs — don’t enter them here, or they would be counted twice. Investment categories count as investing, not spending.' },
      { name: 'occurred_on', label: 'Date', type: 'date', required: true, default: today() },
      { name: 'note', label: 'Note', type: 'text', default: '', display: 'title' },
    ],
  },
  {
    key: 'health', table: 'health_logs', label: 'Health logs', singular: 'log', icon: HeartPulse,
    blurb: 'Workouts, sleep, weight, water and steps.',
    filterField: 'metric', dateField: 'logged_on',
    fields: [
      { name: 'metric', label: 'Metric', type: 'select', default: 'workout', options: ['workout', 'weight', 'sleep', 'water', 'steps'], display: 'badge' },
      { name: 'value', label: 'Value (min / kg / hrs / glasses / steps)', type: 'number', min: 0, step: 0.1, required: true, display: 'title' },
      { name: 'logged_on', label: 'Date', type: 'date', required: true, default: today() },
      { name: 'note', label: 'Note', type: 'text', default: '' },
    ],
  },
  {
    key: 'habits', table: 'habits', label: 'Habits', singular: 'habit', icon: Repeat,
    blurb: 'Daily check-ins and streaks.',
    fields: [
      { name: 'name', label: 'Habit', type: 'text', required: true, display: 'title' },
      { name: 'target_per_week', label: 'Target days per week', type: 'number', min: 1, max: 7, step: 1, default: 7 },
    ],
  },
  {
    key: 'tasks', table: 'tasks', label: 'Tasks & chores', singular: 'task', icon: ListChecks,
    blurb: 'Errands, chores and to-dos.',
    filterField: 'status', dateField: 'due_date',
    fields: [
      { name: 'title', label: 'Task', type: 'text', required: true, display: 'title' },
      { name: 'status', label: 'Status', type: 'select', default: 'todo', options: ['todo', 'doing', 'done'], display: 'badge' },
      { name: 'priority', label: 'Priority', type: 'select', default: 'medium', options: ['low', 'medium', 'high'] },
      { name: 'due_date', label: 'Due date', type: 'date' },
    ],
  },
  {
    key: 'travel', table: 'trips', label: 'Travel', singular: 'trip', icon: Plane,
    blurb: 'Trips from idea to booked to remembered.',
    filterField: 'status', dateField: 'start_date',
    fields: [
      { name: 'destination', label: 'Destination', type: 'text', required: true, display: 'title' },
      { name: 'status', label: 'Status', type: 'select', default: 'idea', options: ['idea', 'planned', 'booked', 'done'], display: 'badge' },
      { name: 'start_date', label: 'Start', type: 'date' },
      { name: 'end_date', label: 'End', type: 'date' },
      { name: 'budget', label: 'Budget', type: 'number', min: 0, step: 1, default: 0, display: 'money' },
      { name: 'notes', label: 'Notes', type: 'textarea', default: '', display: 'long' },
      { name: 'photo_path', label: 'Photo', type: 'photo', display: 'photo' },
    ],
  },
  {
    key: 'journal', table: 'journal_entries', label: 'Journal', singular: 'entry', icon: BookHeart,
    blurb: 'Reflections and memories.',
    dateField: 'entry_date',
    fields: [
      { name: 'title', label: 'Title', type: 'text', required: true, display: 'title' },
      { name: 'entry_date', label: 'Date', type: 'date', required: true, default: today() },
      { name: 'mood', label: 'Mood (1 low – 5 great)', type: 'number', min: 1, max: 5, step: 1, default: 3 },
      { name: 'body', label: 'Entry', type: 'textarea', default: '', display: 'long' },
      { name: 'photo_path', label: 'Photo', type: 'photo', display: 'photo' },
    ],
  },
  {
    key: 'career', table: 'career_items', label: 'Career & learning', singular: 'item', icon: GraduationCap,
    blurb: 'Skills, courses, certifications, roles and milestones.',
    filterField: 'status', dateField: 'due_date',
    fields: [
      { name: 'title', label: 'Title', type: 'text', required: true, display: 'title' },
      { name: 'kind', label: 'Type', type: 'select', default: 'skill', options: ['skill', 'course', 'certification', 'role', 'project', 'book', 'milestone'] },
      { name: 'status', label: 'Status', type: 'select', default: 'planned', options: ['planned', 'in_progress', 'done'], display: 'badge' },
      { name: 'progress', label: 'Progress (%)', type: 'number', min: 0, max: 100, step: 1, default: 0, display: 'progress' },
      { name: 'due_date', label: 'Target date', type: 'date' },
      { name: 'notes', label: 'Notes', type: 'textarea', default: '', display: 'long' },
    ],
  },
  {
    key: 'hobbies', table: 'hobbies', label: 'Hobbies', singular: 'hobby', icon: Palette,
    blurb: 'Things you love doing, and the time you give them.',
    filterField: 'status',
    fields: [
      { name: 'name', label: 'Hobby', type: 'text', required: true, display: 'title' },
      { name: 'category', label: 'Category', type: 'select', default: 'Creative', options: ['Creative', 'Outdoors', 'Games', 'Music', 'Sports', 'Food', 'Crafts', 'Reading', 'Other'] },
      { name: 'status', label: 'Status', type: 'select', default: 'active', options: ['exploring', 'active', 'paused'], display: 'badge' },
      { name: 'hours_logged', label: 'Hours spent so far', type: 'number', min: 0, step: 0.5, default: 0 },
      { name: 'notes', label: 'Notes', type: 'textarea', default: '', display: 'long' },
    ],
  },
  {
    key: 'notes', table: 'notes', label: 'Notes & lists', singular: 'note', icon: StickyNote,
    blurb: 'Wishlists, gift ideas, documents, anything that doesn’t fit elsewhere.',
    filterField: 'category',
    fields: [
      { name: 'title', label: 'Title', type: 'text', required: true, display: 'title' },
      { name: 'category', label: 'Category', type: 'select', default: 'General', options: ['General', 'Wishlist', 'Gift ideas', 'Home', 'Documents', 'Recipes', 'Other'] },
      { name: 'body', label: 'Content', type: 'textarea', default: '', display: 'long' },
    ],
  },
  // ───── wealth ─────
  {
    key: 'accounts', table: 'accounts', label: 'Cash & savings', singular: 'account', icon: Landmark,
    blurb: 'Savings, current and fixed-deposit accounts, the emergency fund and cash. Record each pot of money once.',
    filterField: 'kind',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true, display: 'title' },
      { name: 'kind', label: 'Type', type: 'select', default: 'savings', options: ['savings', 'current', 'fixed_deposit', 'emergency_fund', 'cash'], display: 'badge' },
      { name: 'balance', label: 'Current balance', type: 'number', min: 0, step: 0.01, required: true, default: 0, display: 'money' },
      { name: 'institution', label: 'Bank / institution', type: 'text', default: '' },
      { name: 'interest_rate', label: 'Interest rate (% p.a.)', type: 'number', min: 0, max: 100, step: 0.01 },
      { name: 'maturity_date', label: 'Maturity date (deposits)', type: 'date' },
    ],
  },
  {
    key: 'holdings', table: 'holdings', label: 'Investments', singular: 'holding', icon: LineChart,
    blurb: 'Stocks, mutual funds, ESOP/RSU, gold, silver and more. You enter the price — the app never invents market values.',
    filterField: 'asset_class',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true, display: 'title' },
      { name: 'asset_class', label: 'Asset class', type: 'select', default: 'stock', options: ['stock', 'mutual_fund', 'equity_comp', 'gold', 'silver', 'other_metal', 'other'], display: 'badge' },
      { name: 'symbol', label: 'Ticker / scheme / purity', type: 'text', default: '' },
      { name: 'quantity', label: 'Units owned or vested (grams for metals)', type: 'number', min: 0, step: 0.0001, required: true, default: 0 },
      { name: 'unvested_quantity', label: 'Unvested units (excluded from net worth)', type: 'number', min: 0, step: 0.0001, default: 0 },
      { name: 'avg_cost', label: 'Average buy price per unit', type: 'number', min: 0, step: 0.0001, default: 0 },
      { name: 'strike_price', label: 'Strike price per unit (ESOPs only)', type: 'number', min: 0, step: 0.0001, default: 0 },
      { name: 'current_price', label: 'Current price per unit', type: 'number', min: 0, step: 0.0001, required: true, default: 0 },
      { name: 'price_date', label: 'Price as of', type: 'date', default: today() },
    ],
  },
  {
    key: 'liabilities', table: 'liabilities', label: 'Other debts', singular: 'debt', icon: CreditCard,
    blurb: 'Simple one-line debts (e.g. money owed to a friend). Loans with EMIs and credit cards have their own tabs with monthly tracking — add those there instead, so they are not counted twice.',
    filterField: 'kind',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true, display: 'title' },
      { name: 'kind', label: 'Type', type: 'select', default: 'personal_loan', options: ['home_loan', 'car_loan', 'education_loan', 'personal_loan', 'credit_card', 'other'], display: 'badge' },
      { name: 'outstanding', label: 'Outstanding amount', type: 'number', min: 0, step: 0.01, required: true, default: 0, display: 'money' },
      { name: 'monthly_payment', label: 'Monthly payment / EMI', type: 'number', min: 0, step: 0.01, default: 0 },
      { name: 'interest_rate', label: 'Interest rate (% p.a.)', type: 'number', min: 0, max: 100, step: 0.01 },
      { name: 'lender', label: 'Lender', type: 'text', default: '' },
    ],
  },
]

export const moduleByKey = (key: string) => {
  const m = MODULES.find((x) => x.key === key)
  if (!m) throw new Error(`Unknown module ${key}`)
  return m
}
