import { useCallback, useMemo } from 'react'
import type { RecordRow } from '../data/types'
import { inScope, type Scope } from './analytics'
import { useRecords } from './useRecords'
import { EMPTY_FINANCE, type FinanceData } from './wealth'

/** Postgres / PostgREST wording when migration 0006 hasn't been applied yet. */
const MISSING = /does not exist|schema cache|could not find the table|42P01|PGRST205/i

/**
 * Loads everything the finance screens need. If the month-wise tracking tables don't exist yet (migration 0006 not run)
 * the old features keep working and `trackingUnavailable` is true instead of the whole page failing.
 */
export function useFinanceData() {
  const accounts = useRecords('accounts'), holdings = useRecords('holdings'), liabilities = useRecords('liabilities'), transactions = useRecords('transactions')
  const loans = useRecords('loans'), loanPayments = useRecords('loan_payments'), cards = useRecords('credit_cards'),
    cardTxns = useRecords('card_transactions'), cardPays = useRecords('card_payments'), goals = useRecords('savings_goals'), goalEntries = useRecords('savings_entries')
  const base = [accounts, holdings, liabilities, transactions]
  const tracking = [loans, loanPayments, cards, cardTxns, cardPays, goals, goalEntries]

  const trackingUnavailable = tracking.some((t) => t.error && MISSING.test(t.error))
  const loading = [...base, ...tracking].some((h) => h.loading)
  const error = base.find((h) => h.error)?.error ?? tracking.find((h) => h.error && !MISSING.test(h.error))?.error ?? null
  const reloaders = [...base, ...tracking].map((h) => h.reload)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(() => { reloaders.forEach((r) => void r()) }, reloaders)

  /** Rows restricted to a visibility scope. Child records follow their parent. */
  const scoped = useCallback((scope: Scope, me: string) => {
    const ok = (r: RecordRow) => inScope(r, scope, me)
    const L = loans.rows.filter(ok), C = cards.rows.filter(ok), G = goals.rows.filter(ok)
    const ids = (rows: RecordRow[]) => new Set(rows.map((r) => r.id))
    const l = ids(L), c = ids(C), g = ids(G)
    const fin: FinanceData = {
      loans: L, loanPayments: loanPayments.rows.filter((p) => l.has(String(p.loan_id))),
      cards: C, cardTxns: cardTxns.rows.filter((t) => c.has(String(t.card_id))), cardPays: cardPays.rows.filter((p) => c.has(String(p.card_id))),
      goals: G, goalEntries: goalEntries.rows.filter((e) => g.has(String(e.goal_id))),
    }
    return {
      fin: trackingUnavailable ? EMPTY_FINANCE : fin,
      accounts: accounts.rows.filter(ok), holdings: holdings.rows.filter(ok), liabilities: liabilities.rows.filter(ok), transactions: transactions.rows.filter(ok),
    }
  }, [loans.rows, loanPayments.rows, cards.rows, cardTxns.rows, cardPays.rows, goals.rows, goalEntries.rows, accounts.rows, holdings.rows, liabilities.rows, transactions.rows, trackingUnavailable])

  return useMemo(() => ({
    accounts, holdings, liabilities, transactions, loans, loanPayments, cards, cardTxns, cardPays, goals, goalEntries,
    loading, error, trackingUnavailable, reload, scoped,
  }), [accounts, holdings, liabilities, transactions, loans, loanPayments, cards, cardTxns, cardPays, goals, goalEntries, loading, error, trackingUnavailable, reload, scoped])
}
export type FinanceHooks = ReturnType<typeof useFinanceData>
