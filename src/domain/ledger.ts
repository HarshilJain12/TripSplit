/**
 * The unified ledger (PROJECT_PLAN §14, §15, §17): totals, per-member
 * balances, per-context sums and estimate / budget comparisons. Pure and
 * integer-only.
 *
 * Inputs are ACTUAL expenses with their STORED allocation rows. Nothing here
 * recomputes a split from the current member list, and nothing here reads an
 * estimate: estimates enter only `compareEstimate` / `budgetSummary`, as
 * separate arguments, and never touch a balance or an actual total.
 */
import { sumMinor } from './money'

export type LedgerAllocation = { member_id: string; amount_minor: number }

export type LedgerExpense = {
  id: string
  amount_minor: number
  paid_by: string
  deleted_at: string | null
  stop_id: string | null
  leg_id: string | null
  allocations: readonly LedgerAllocation[]
}

const live = <T extends { deleted_at: string | null }>(xs: readonly T[]) => xs.filter((e) => e.deleted_at === null)

/** Total actual spend (deleted expenses excluded). */
export function totalSpend(expenses: readonly LedgerExpense[]): number {
  return sumMinor(live(expenses).map((e) => e.amount_minor))
}

export type MemberBalance = {
  memberId: string
  /** What they paid for the group. */
  paid: number
  /** Their share of everything (stored allocations). */
  consumed: number
  /** paid − consumed: positive = is owed, negative = owes. Own share is never owed to self. */
  net: number
}

/**
 * Per-member paid / consumed / net. `memberIds` (every member, left ones too,
 * in display order) fixes the output order; anyone appearing only in the
 * ledger is appended so no money is ever dropped.
 */
export function memberBalances(expenses: readonly LedgerExpense[], memberIds: readonly string[]): MemberBalance[] {
  const paid = new Map<string, number>()
  const consumed = new Map<string, number>()
  const order = [...memberIds]
  const known = new Set(order)
  const touch = (id: string) => {
    if (!known.has(id)) {
      known.add(id)
      order.push(id)
    }
  }
  for (const e of live(expenses)) {
    touch(e.paid_by)
    paid.set(e.paid_by, sumMinor([paid.get(e.paid_by) ?? 0, e.amount_minor]))
    for (const a of e.allocations) {
      touch(a.member_id)
      consumed.set(a.member_id, sumMinor([consumed.get(a.member_id) ?? 0, a.amount_minor]))
    }
  }
  return order.map((memberId) => {
    const p = paid.get(memberId) ?? 0
    const c = consumed.get(memberId) ?? 0
    return { memberId, paid: p, consumed: c, net: p - c }
  })
}

export type LedgerCheck = { ok: boolean; total: number; paid: number; consumed: number; netSum: number; badExpenseIds: string[] }

/** Reconciliation: Σpaid = Σconsumed = total, Σnet = 0, and every expense's allocations sum to its amount. */
export function reconcile(expenses: readonly LedgerExpense[], balances: readonly MemberBalance[]): LedgerCheck {
  const total = totalSpend(expenses)
  const paid = sumMinor(balances.map((b) => b.paid))
  const consumed = sumMinor(balances.map((b) => b.consumed))
  const netSum = balances.reduce((s, b) => s + b.net, 0)
  const badExpenseIds = live(expenses)
    .filter((e) => sumMinor(e.allocations.map((a) => a.amount_minor)) !== e.amount_minor)
    .map((e) => e.id)
  return { ok: paid === total && consumed === total && netSum === 0 && badExpenseIds.length === 0, total, paid, consumed, netSum, badExpenseIds }
}

// ------------------------------------------------------------ contexts ----

export type ExpenseContext = { kind: 'general' } | { kind: 'stop'; id: string } | { kind: 'leg'; id: string }

export function contextOf(e: Pick<LedgerExpense, 'stop_id' | 'leg_id'>): ExpenseContext {
  if (e.stop_id) return { kind: 'stop', id: e.stop_id }
  if (e.leg_id) return { kind: 'leg', id: e.leg_id }
  return { kind: 'general' }
}

export type ContextTotal = { total: number; count: number }

/**
 * Actual totals per stop id and per leg id, plus the general (unlinked) total.
 * Each expense has at most one context, so the parts sum to totalSpend.
 */
export function contextTotals(expenses: readonly LedgerExpense[]): {
  stops: Map<string, ContextTotal>
  legs: Map<string, ContextTotal>
  general: ContextTotal
} {
  const stops = new Map<string, ContextTotal>()
  const legs = new Map<string, ContextTotal>()
  const general: ContextTotal = { total: 0, count: 0 }
  const add = (map: Map<string, ContextTotal>, id: string, amount: number) => {
    const cur = map.get(id) ?? { total: 0, count: 0 }
    map.set(id, { total: sumMinor([cur.total, amount]), count: cur.count + 1 })
  }
  for (const e of live(expenses)) {
    if (e.stop_id) add(stops, e.stop_id, e.amount_minor)
    else if (e.leg_id) add(legs, e.leg_id, e.amount_minor)
    else {
      general.total = sumMinor([general.total, e.amount_minor])
      general.count += 1
    }
  }
  return { stops, legs, general }
}

/**
 * A collapsed location group's actual total: its stops plus the journeys
 * BETWEEN two of its stops. Journeys into / out of the group stay on their own
 * connector, so nothing is counted twice. `null` when nothing was recorded
 * (never shown as ₹0).
 */
export function groupTotal(
  totals: ReturnType<typeof contextTotals>,
  stopIds: readonly string[],
  internalLegIds: readonly string[],
): ContextTotal | null {
  let total = 0
  let count = 0
  for (const id of stopIds) {
    const t = totals.stops.get(id)
    if (t) {
      total = sumMinor([total, t.total])
      count += t.count
    }
  }
  for (const id of internalLegIds) {
    const t = totals.legs.get(id)
    if (t) {
      total = sumMinor([total, t.total])
      count += t.count
    }
  }
  return count === 0 ? null : { total, count }
}

// -------------------------------------------------- estimates & budget ----

export type EstimateComparison =
  | { kind: 'no_estimate' }
  | { kind: 'no_actual'; estimate: number }
  | { kind: 'below' | 'above' | 'equal'; estimate: number; actual: number; difference: number }

/** Estimated vs actual for one stop / journey. difference is always ≥ 0; `kind` says which way. */
export function compareEstimate(estimate: number | null, actual: number | null): EstimateComparison {
  if (estimate === null) return { kind: 'no_estimate' }
  if (actual === null) return { kind: 'no_actual', estimate }
  if (actual === estimate) return { kind: 'equal', estimate, actual, difference: 0 }
  return actual < estimate
    ? { kind: 'below', estimate, actual, difference: estimate - actual }
    : { kind: 'above', estimate, actual, difference: actual - estimate }
}

export type BudgetSummary = {
  budget: number | null
  /** Sum of stop + journey estimates (live items only), or null when none is set. */
  estimates: number | null
  actual: number
  /** budget − actual (negative = over budget); null without a budget. */
  remaining: number | null
  /** Whole percent of the budget used (floor), null without a positive budget — never a misleading %. */
  utilisationPct: number | null
  over: boolean
}

/**
 * Budget vs actual and the sum of item estimates, kept as SEPARATE figures
 * (never added together). `estimates` are the per-item estimate values.
 */
export function budgetSummary(budget: number | null, estimates: readonly (number | null)[], actual: number): BudgetSummary {
  const set = estimates.filter((e): e is number => e !== null)
  const estimateSum = set.length ? sumMinor(set) : null
  const remaining = budget === null ? null : budget - actual
  const utilisationPct = budget === null || budget <= 0 ? null : Number((BigInt(actual) * 100n) / BigInt(budget))
  return { budget, estimates: estimateSum, actual, remaining, utilisationPct, over: remaining !== null && remaining < 0 }
}
