/**
 * Splitting one expense between its beneficiaries (PROJECT_PLAN §14). Pure,
 * deterministic, integer-only. The database RPC (migration 0008) computes the
 * equal split with the same rule, so client and server always agree.
 */
import { isMinor, MAX_AMOUNT_MINOR } from './money'

export type Allocation = { memberId: string; amount: number }

/** Minimal member shape for the stable remainder order. */
export type OrderedMember = { id: string; joined_at: string }

/** Code-unit comparison (same as Postgres "C"/uuid ordering for lowercase ids). Never localeCompare. */
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** The documented stable order: joined_at, then id. */
export function remainderOrder<T extends OrderedMember>(members: readonly T[]): T[] {
  return [...members].sort((a, b) => Date.parse(a.joined_at) - Date.parse(b.joined_at) || cmp(a.id, b.id))
}

export type SplitErrorCode = 'no_beneficiaries' | 'duplicate_beneficiary' | 'invalid_amount' | 'amount_too_small'

export class SplitError extends Error {
  readonly code: SplitErrorCode
  constructor(code: SplitErrorCode) {
    super(code)
    this.code = code
  }
}

/**
 * Equal split: base = floor(total / n), r = total mod n; the first r
 * beneficiaries IN THE GIVEN ORDER get one extra minor unit. Pass ids already
 * in remainderOrder. ₹100.00 / 3 → 33.34, 33.33, 33.33.
 */
export function equalSplit(totalMinor: number, orderedIds: readonly string[]): Allocation[] {
  if (!isMinor(totalMinor) || totalMinor === 0 || totalMinor > MAX_AMOUNT_MINOR) throw new SplitError('invalid_amount')
  if (orderedIds.length === 0) throw new SplitError('no_beneficiaries')
  if (new Set(orderedIds).size !== orderedIds.length) throw new SplitError('duplicate_beneficiary')
  const n = orderedIds.length
  // Every stored share is > 0: 0.02 can't be shared by three people.
  if (totalMinor < n) throw new SplitError('amount_too_small')
  const base = Math.floor(totalMinor / n)
  const r = totalMinor - base * n
  return orderedIds.map((memberId, i) => ({ memberId, amount: base + (i < r ? 1 : 0) }))
}

/** Equal split over members (any order in): sorts by (joined_at, id) first. */
export function equalSplitMembers(totalMinor: number, members: readonly OrderedMember[]): Allocation[] {
  return equalSplit(
    totalMinor,
    remainderOrder(members).map((m) => m.id),
  )
}

export type ExactIssue =
  | { code: 'no_beneficiaries' }
  | { code: 'duplicate_beneficiary'; memberId: string }
  | { code: 'unknown_member'; memberId: string }
  | { code: 'invalid_amount'; memberId: string }
  /** difference = total − allocated: positive = still to assign, negative = over-assigned. */
  | { code: 'sum_mismatch'; difference: number }

export type ExactCheck = { ok: true } | { ok: false; issues: ExactIssue[] }

/**
 * Exact split: every amount a positive safe integer (leave someone out instead of 0), each beneficiary once,
 * every beneficiary a valid member, at least one beneficiary, and the amounts
 * summing EXACTLY to the total. Never adjusts anything.
 */
export function validateExact(totalMinor: number, allocations: readonly Allocation[], validMemberIds: ReadonlySet<string>): ExactCheck {
  const issues: ExactIssue[] = []
  if (allocations.length === 0) issues.push({ code: 'no_beneficiaries' })
  const seen = new Set<string>()
  let sum = 0
  let sumOk = true
  for (const a of allocations) {
    if (seen.has(a.memberId)) issues.push({ code: 'duplicate_beneficiary', memberId: a.memberId })
    seen.add(a.memberId)
    if (!validMemberIds.has(a.memberId)) issues.push({ code: 'unknown_member', memberId: a.memberId })
    if (!isMinor(a.amount) || a.amount === 0) {
      issues.push({ code: 'invalid_amount', memberId: a.memberId })
      sumOk = false
    } else {
      sum += a.amount
    }
  }
  if (sumOk && allocations.length > 0 && sum !== totalMinor) issues.push({ code: 'sum_mismatch', difference: totalMinor - sum })
  return issues.length === 0 ? { ok: true } : { ok: false, issues }
}

/** Live "total / allocated / remaining" for the exact-split form. `null` entries are blank boxes. */
export function exactProgress(totalMinor: number, amounts: readonly (number | null)[]): { allocated: number; remaining: number } {
  let allocated = 0
  for (const a of amounts) if (a !== null) allocated += a
  return { allocated, remaining: totalMinor - allocated }
}
