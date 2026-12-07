import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { contextTotals, memberBalances, reconcile, totalSpend } from '@/domain/ledger'
import type { Result } from '@/features/route/routeContext'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { errorText } from '@/hooks/useAsyncData'
import { supabase } from '@/lib/supabase'
import { beginWrite, trackChannel } from '@/lib/syncStatus'
import * as api from '@/services/expenses'
import type { Expense, ExpenseInput } from '@/services/expenses'
import { ExpenseFormDialog } from './ExpenseFormDialog'
import { ExpensesContext, type ExpenseFormRequest, type ExpensesContextValue } from './expensesContext'

/**
 * Loads the trip's ledger and keeps it live: one Realtime channel on THIS
 * trip's expenses (any change → refetch the whole ledger as one snapshot),
 * plus refetch on tab focus / reconnect. Every derived figure is computed by
 * domain/ledger from the stored rows.
 */
export function ExpensesProvider({ children }: { children: ReactNode }) {
  const { trip, members, me, isAdmin } = useTripWorkspace()
  const tripId = trip.id
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [form, setForm] = useState<ExpenseFormRequest | null>(null)
  const latest = useRef(0)

  useEffect(() => {
    const id = ++latest.current
    api
      .listExpenses(tripId)
      .then((rows) => {
        if (id !== latest.current) return
        setExpenses(rows)
        setStatus('ready')
        setError(null)
      })
      .catch((e: unknown) => {
        if (id !== latest.current) return
        setStatus('error')
        setError(errorText(e))
      })
  }, [tripId, attempt])

  const reload = useCallback(async () => {
    const id = ++latest.current
    try {
      const rows = await api.listExpenses(tripId)
      if (id === latest.current) {
        setExpenses(rows)
        setStatus('ready')
        setError(null)
      }
    } catch {
      /* keep what we have; the sync indicator shows connection trouble */
    }
  }, [tripId])

  useEffect(() => {
    let timer: number | undefined
    const soon = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void reload(), 200)
    }
    const tracked = trackChannel(`expenses:${tripId}`, soon)
    const channel = supabase
      .channel(`trip-expenses:${tripId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses', filter: `trip_id=eq.${tripId}` }, soon)
      .subscribe(tracked.onStatus)
    const onVisible = () => {
      if (document.visibilityState === 'visible') soon()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', soon)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', soon)
      tracked.dispose()
      void supabase.removeChannel(channel)
    }
  }, [tripId, reload])

  const run = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<Result<T>> => {
      const done = beginWrite()
      try {
        const value = await fn()
        done(true)
        await reload()
        return { ok: true, value }
      } catch (e) {
        done(false)
        // A conflict / vanished expense: show the latest data straight away.
        await reload()
        return { ok: false, error: errorText(e) }
      }
    },
    [reload],
  )

  const value = useMemo<ExpensesContextValue>(() => {
    const memberIds = members.map((m) => m.id)
    const balances = memberBalances(expenses, memberIds)
    return {
      status,
      error,
      expenses,
      total: totalSpend(expenses),
      balances,
      totals: contextTotals(expenses),
      check: reconcile(expenses, balances),
      retry: () => {
        setStatus('loading')
        setAttempt((n) => n + 1)
      },
      reload,
      create: (clientId: string, input: ExpenseInput) => run(async () => (await api.createExpense(tripId, clientId, input)).id),
      update: (expense: Expense, input: ExpenseInput) =>
        run(async () => {
          await api.updateExpense(expense.id, expense.version, input)
        }),
      remove: (expense: Expense) => run(() => api.deleteExpense(expense.id, expense.version)),
      openForm: setForm,
      canModify: (e: Expense) => trip.status !== 'completed' && me?.status === 'active' && (isAdmin || e.recorded_by === me.id),
    }
  }, [expenses, status, error, members, reload, run, tripId, trip.status, me, isAdmin])

  return (
    <ExpensesContext.Provider value={value}>
      {children}
      {form && <ExpenseFormDialog key={form.mode === 'edit' ? form.expense.id : 'new'} request={form} onClose={() => setForm(null)} />}
    </ExpensesContext.Provider>
  )
}
