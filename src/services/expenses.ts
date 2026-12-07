import { supabase } from '@/lib/supabase'
import { TripServiceError } from '@/features/trips/messages'
import { expenseErrorMessage } from '@/features/expenses/messages'
import type { ExpenseCategory, ExpenseClassification, ExpenseRow, SplitMethod } from '@/types/database'

/**
 * Data access for the expense ledger (migration 0008). Reads are one query
 * (expenses with their allocation rows embedded = one consistent snapshot);
 * every write is an RPC that validates and stores the whole expense and its
 * allocations in one transaction.
 */

export type Expense = ExpenseRow & { allocations: { member_id: string; amount_minor: number }[] }

/** Live (not deleted) expenses of a trip with their stored allocations, newest moment first. */
export async function listExpenses(tripId: string): Promise<Expense[]> {
  const { data, error } = await supabase
    .from('expenses')
    .select('*, allocations:expense_allocations(member_id, amount_minor)')
    .eq('trip_id', tripId)
    .is('deleted_at', null)
    .order('occurred_at', { ascending: false })
    .order('created_at', { ascending: false })
  if (error) fail(error)
  return (data ?? []).map((e) => ({
    ...e,
    // bigint columns arrive as JSON numbers; amounts are capped far below 2^53 by the database.
    amount_minor: Number(e.amount_minor),
    version: Number(e.version),
    allocations: (e.allocations ?? []).map((a) => ({ member_id: a.member_id, amount_minor: Number(a.amount_minor) })),
  }))
}

export type ExpenseInput = {
  title: string
  amountMinor: number
  category: ExpenseCategory
  occurredAt: string
  paidBy: string
  splitMethod: SplitMethod
  /** Equal: amounts ignored (the server computes them). Exact: every amount > 0, summing to amountMinor. */
  allocations: { memberId: string; amountMinor?: number }[]
  classification: ExpenseClassification
  serviceAt: string | null
  stopId: string | null
  legId: string | null
  notes: string | null
  override: boolean
  overrideReason: string | null
}

function args(input: ExpenseInput) {
  return {
    p_title: input.title.trim(),
    p_amount_minor: input.amountMinor,
    p_category: input.category,
    p_occurred_at: input.occurredAt,
    p_paid_by: input.paidBy,
    p_split_method: input.splitMethod,
    p_allocations: input.allocations.map((a) =>
      input.splitMethod === 'exact' ? { member_id: a.memberId, amount_minor: a.amountMinor } : { member_id: a.memberId },
    ),
    p_classification: input.classification,
    p_service_at: input.classification === 'fixed_advance' ? input.serviceAt : null,
    p_stop_id: input.stopId,
    p_leg_id: input.legId,
    p_notes: input.notes?.trim() || null,
    p_override: input.override,
    p_override_reason: input.override ? input.overrideReason?.trim() || null : null,
  }
}

/**
 * `clientId` makes the call idempotent: a retry after a network hiccup (or a
 * double tap) returns the expense already created instead of a duplicate.
 */
export async function createExpense(tripId: string, clientId: string, input: ExpenseInput): Promise<{ id: string; version: number }> {
  const { data, error } = await supabase.rpc('create_expense', { p_trip_id: tripId, p_id: clientId, ...args(input) })
  if (error) fail(error)
  return { id: data.id, version: Number(data.version) }
}

/** Replaces the expense and its allocations, only if nobody saved it since `expectedVersion`. */
export async function updateExpense(expenseId: string, expectedVersion: number, input: ExpenseInput): Promise<{ version: number }> {
  const { data, error } = await supabase.rpc('update_expense', {
    p_expense_id: expenseId,
    p_expected_version: expectedVersion,
    ...args(input),
  })
  if (error) fail(error)
  return { version: Number(data.version) }
}

/** Soft delete: totals and balances stop counting it; history is kept. */
export async function deleteExpense(expenseId: string, expectedVersion: number): Promise<void> {
  const { error } = await supabase.rpc('delete_expense', { p_expense_id: expenseId, p_expected_version: expectedVersion })
  if (error) fail(error)
}

function fail(error: { message?: string; code?: string; details?: string }): never {
  const text = `${error.message ?? ''} ${error.details ?? ''}`
  throw new TripServiceError(expenseErrorMessage(error), /expense_conflict|expense_not_found|context_not_found/.test(text))
}
