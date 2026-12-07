import { createContext, useContext } from 'react'
import type { contextTotals, LedgerCheck, MemberBalance } from '@/domain/ledger'
import type { Result } from '@/features/route/routeContext'
import type { Expense, ExpenseInput } from '@/services/expenses'

/** What the expense form opens with. */
export type ExpenseFormRequest =
  | { mode: 'create'; context?: { kind: 'stop' | 'leg'; id: string } | null; prefillAmountMinor?: number | null; category?: Expense['category'] }
  | { mode: 'edit'; expense: Expense }

export type ExpensesContextValue = {
  status: 'loading' | 'ready' | 'error'
  error: string | null
  /** Live expenses with their STORED allocations, newest first. */
  expenses: Expense[]
  /** Derived from the stored rows (domain/ledger); never from estimates. */
  total: number
  balances: MemberBalance[]
  totals: ReturnType<typeof contextTotals>
  check: LedgerCheck
  retry: () => void
  reload: () => Promise<void>

  create: (clientId: string, input: ExpenseInput) => Promise<Result<string>>
  update: (expense: Expense, input: ExpenseInput) => Promise<Result>
  remove: (expense: Expense) => Promise<Result>

  /** Opens the shared Add / Edit expense dialog. */
  openForm: (request: ExpenseFormRequest) => void
  /** UI hint: the signed-in member recorded it, or is an admin. The database enforces the real rule. */
  canModify: (expense: Expense) => boolean
}

export const ExpensesContext = createContext<ExpensesContextValue | null>(null)

export function useExpenses(): ExpensesContextValue {
  const ctx = useContext(ExpensesContext)
  if (!ctx) throw new Error('useExpenses must be used inside <ExpensesProvider>')
  return ctx
}
