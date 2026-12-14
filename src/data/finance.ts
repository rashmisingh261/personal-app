import type { Field } from './modules'

const today = () => new Date().toISOString().slice(0, 10)
const dayOf = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Number(v.slice(8, 10)) : '')

export const loanFields: Field[] = [
  { name: 'name', label: 'Loan name', type: 'text', required: true, help: 'e.g. Car loan' },
  { name: 'lender', label: 'Lender / bank', type: 'text', default: '' },
  { name: 'original_amount', label: 'Original loan amount', type: 'number', min: 0.01, step: 'any' as unknown as number, required: true },
  { name: 'disbursement_date', label: 'Loan disbursement date', type: 'date', nullable: true },
  { name: 'interest_rate', label: 'Interest rate (% per year)', type: 'number', min: 0, max: 100, required: true, help: 'Reducing-balance rate from your loan agreement.' },
  { name: 'tenure_months', label: 'Loan tenure (months)', type: 'number', min: 1, max: 600, step: 1, required: true },
  { name: 'emi_amount', label: 'Monthly EMI', type: 'number', min: 0, required: true, help: 'The fixed EMI from your loan agreement.' },
  { name: 'emi_start_date', label: 'EMI start date (first EMI due date)', type: 'date', required: true },
  { name: 'emi_due_day', label: 'EMI due day of every month', type: 'number', min: 1, max: 31, step: 1, required: true, syncFrom: { field: 'emi_start_date', fn: dayOf }, help: 'e.g. 5 if your EMI is due on the 5th. Filled from the start date; change it if later EMIs fall on a different day.' },
  { name: 'outstanding_principal', label: 'Current outstanding principal', type: 'number', min: 0, required: true, syncFrom: { field: 'original_amount', fn: (v) => v }, help: 'Principal you still owe on the date below. For a brand-new loan this is the loan amount.' },
  { name: 'balance_as_of', label: 'Outstanding principal as of', type: 'date', required: true, default: today(), syncFrom: { field: 'disbursement_date', fn: (v) => v || today() }, help: 'Entering an older loan? Use today’s date. EMIs due on or before this date count as already paid.' },
  { name: 'status', label: 'Loan status', type: 'select', default: 'active', options: ['active', 'closed'] },
]

export const cardFields: Field[] = [
  { name: 'name', label: 'Card name', type: 'text', required: true, help: 'e.g. HDFC Regalia' },
  { name: 'bank', label: 'Bank', type: 'text', default: '' },
  { name: 'credit_limit', label: 'Credit limit', type: 'number', min: 0, required: true },
  { name: 'statement_day', label: 'Billing cycle: statement generated on day', type: 'number', min: 1, max: 28, step: 1, required: true, help: 'Day of the month your statement is generated (1–28). Purchases up to and including this day go on that month’s bill.' },
  { name: 'payment_due_day', label: 'Payment due day of the month', type: 'number', min: 1, max: 31, step: 1, required: true, help: 'e.g. 5 if the bill is due on the 5th. The due date is the first such day after the statement date.' },
  { name: 'opening_balance', label: 'Already billed and unpaid (previous statement dues)', type: 'number', min: 0, default: 0, help: 'Amount from earlier statements you still owe. Enter recent purchases not yet billed as transactions instead.' },
  { name: 'opening_as_of', label: 'Balance as of', type: 'date', required: true, default: today() },
  { name: 'status', label: 'Card status', type: 'select', default: 'active', options: ['active', 'closed'] },
]

export const goalFieldsBase = (accountOptions: string[], accountLabels: Record<string, string>): Field[] => [
  { name: 'name', label: 'Goal name', type: 'text', required: true, help: 'e.g. Emergency Fund, Wedding Fund, Car Fund, Travel Fund' },
  { name: 'destination', label: 'Where the money is kept', type: 'text', default: '', help: 'e.g. “HDFC savings”, “Recurring deposit”. For your reference.' },
  { name: 'account_id', label: 'Held inside this account (optional)', type: 'select', options: ['', ...accountOptions], optionLabels: accountLabels, nullable: true, default: '',
    help: 'If this money sits in an account you added under Cash & savings, pick it so it isn’t counted twice in net worth. Leave empty for a standalone pot.' },
  { name: 'target_amount', label: 'Target amount', type: 'number', min: 0, required: true },
  { name: 'initial_balance', label: 'Initial balance', type: 'number', min: 0, default: 0, help: 'What you had saved for this goal before you started tracking.' },
  { name: 'target_date', label: 'Target completion date (optional)', type: 'date', nullable: true },
  { name: 'monthly_target', label: 'Monthly contribution target (optional)', type: 'number', min: 0, nullable: true },
  { name: 'is_emergency_fund', label: 'This is my emergency fund', type: 'checkbox', default: false },
]
