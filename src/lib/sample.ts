import { backend } from '../data'
import { daysAgo, todayIso } from './analytics'

/** Local-development sample data only. Never used with Supabase. */
export async function loadSampleData() {
  const s = (visibility: 'private' | 'shared', v: Record<string, unknown>) => ({ visibility, ...v })
  const ins = backend.insert.bind(backend)
  await Promise.all([
    ins('goals', s('shared', { title: 'Save for a house deposit', category: 'Finance', status: 'active', progress: 35, target_date: '2027-12-31', description: 'Together' })),
    ins('goals', s('private', { title: 'Run a half marathon', category: 'Health', status: 'active', progress: 50, target_date: '2027-04-01', description: '' })),
    ins('goals', s('shared', { title: 'Learn to cook 10 new recipes', category: 'Home', status: 'done', progress: 100, description: '' })),
    ins('transactions', s('shared', { kind: 'income', amount: 120000, category: 'Salary', occurred_on: daysAgo(10), note: 'Paycheck' })),
    ins('transactions', s('shared', { kind: 'expense', amount: 6400.5, category: 'Groceries', occurred_on: daysAgo(3), note: 'Weekly shop' })),
    ins('transactions', s('private', { kind: 'expense', amount: 2500, category: 'Fun', occurred_on: daysAgo(1), note: 'Concert tickets' })),
    ins('transactions', s('private', { kind: 'expense', amount: 20000, category: 'Savings/Investing transfer', occurred_on: daysAgo(6), note: 'SIP transfer' })),
    ins('transactions', s('shared', { kind: 'expense', amount: 30000, category: 'Rent', occurred_on: daysAgo(8), note: 'Rent' })),
    ...[6, 4, 2, 0].map((d, i) => ins('health_logs', s('private', { metric: 'workout', value: 30 + i * 10, logged_on: daysAgo(d), note: '' }))),
    ins('health_logs', s('private', { metric: 'weight', value: 62.4, logged_on: daysAgo(7), note: '' })),
    ins('health_logs', s('private', { metric: 'weight', value: 62.0, logged_on: daysAgo(1), note: '' })),
    ins('habits', s('shared', { name: 'Evening walk', target_per_week: 5, checkins: [daysAgo(2), daysAgo(1), todayIso()] })),
    ins('habits', s('private', { name: 'Read 20 pages', target_per_week: 7, checkins: [daysAgo(1)] })),
    ins('tasks', s('shared', { title: 'Book dentist', priority: 'high', status: 'todo', due_date: daysAgo(-3) })),
    ins('tasks', s('shared', { title: 'Renew car insurance', priority: 'medium', status: 'doing', due_date: daysAgo(-10) })),
    ins('tasks', s('private', { title: 'Plan surprise gift', priority: 'low', status: 'todo', due_date: null })),
    ins('trips', s('shared', { destination: 'Lisbon', status: 'planned', start_date: daysAgo(-60), end_date: daysAgo(-54), budget: 2400, notes: 'Find a place near Alfama' })),
    ins('trips', s('shared', { destination: 'Kyoto', status: 'idea', start_date: null, end_date: null, budget: 4000, notes: '' })),
    ins('accounts', s('private', { name: 'Main savings', kind: 'savings', institution: 'Sample Bank', balance: 250000, interest_rate: 3.5, maturity_date: null })),
    ins('accounts', s('shared', { name: 'Joint emergency fund', kind: 'emergency_fund', institution: 'Sample Bank', balance: 300000, interest_rate: 3, maturity_date: null })),
    ins('accounts', s('private', { name: 'Fixed deposit', kind: 'fixed_deposit', institution: 'Sample Bank', balance: 500000, interest_rate: 7, maturity_date: daysAgo(-400) })),
    ins('holdings', s('private', { name: 'Sample Corp', asset_class: 'stock', symbol: 'SMPL', quantity: 50, unvested_quantity: 0, avg_cost: 1200, strike_price: 0, current_price: 1500, price_date: todayIso() })),
    ins('holdings', s('private', { name: 'Index Fund', asset_class: 'mutual_fund', symbol: 'IDX', quantity: 1200.5, unvested_quantity: 0, avg_cost: 90, strike_price: 0, current_price: 110, price_date: todayIso() })),
    ins('holdings', s('private', { name: 'Employer RSUs', asset_class: 'equity_comp', symbol: 'EMPL', quantity: 40, unvested_quantity: 60, avg_cost: 0, strike_price: 0, current_price: 2000, price_date: todayIso() })),
    ins('holdings', s('shared', { name: 'Gold coins', asset_class: 'gold', symbol: '24K', quantity: 25, unvested_quantity: 0, avg_cost: 5500, strike_price: 0, current_price: 7000, price_date: todayIso() })),
    ins('holdings', s('shared', { name: 'Silver bars', asset_class: 'silver', symbol: '999', quantity: 500, unvested_quantity: 0, avg_cost: 80, strike_price: 0, current_price: 90, price_date: todayIso() })),
    ins('liabilities', s('shared', { name: 'Home loan', kind: 'home_loan', lender: 'Sample Bank', outstanding: 1200000, monthly_payment: 24000, interest_rate: 8.5 })),
    ins('liabilities', s('private', { name: 'Credit card', kind: 'credit_card', lender: 'Sample Bank', outstanding: 18000, monthly_payment: 0, interest_rate: null })),
    ins('career_items', s('private', { title: 'Cloud certification', kind: 'certification', status: 'in_progress', progress: 40, due_date: daysAgo(-90), notes: '' })),
    ins('hobbies', s('shared', { name: 'Pottery', category: 'Crafts', status: 'active', hours_logged: 12, notes: 'Saturday class' })),
    ins('notes', s('shared', { title: 'Gift ideas', category: 'Gift ideas', body: 'Something handmade' })),
    ins('journal_entries', s('private', { title: 'A good week', body: 'Felt strong and calm.', mood: 4, entry_date: daysAgo(2) })),
    ins('journal_entries', s('shared', { title: 'Anniversary dinner', body: 'The little place by the river.', mood: 5, entry_date: daysAgo(5) })),
  ])
}
