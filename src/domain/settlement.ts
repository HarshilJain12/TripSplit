/**
 * Debt settlement (PROJECT_PLAN §18, AGENTS §4): turns per-member NET balances
 * (paid − consumed, integer minor units, summing to exactly 0) into a short
 * list of payments "debtor pays creditor X".
 *
 * Strategy
 *  - Zero balances are dropped; the rest keep the caller's order (members by
 *    `joined_at`, then `id`), which makes every tie deterministic.
 *  - Up to EXACT_LIMIT non-zero members: EXACT minimum number of payments.
 *    The minimum equals  n − g,  where g is the largest number of disjoint
 *    groups that each sum to 0 (each group of k people needs k − 1 payments
 *    and never fewer). g is found by a bitmask DP over subsets:
 *      best[mask] = max over i in mask of best[mask without i] + (sum[mask] = 0 ? 1 : 0)
 *    and the path that achieves it yields the groups; each group is then
 *    settled by greedy matching, which needs exactly k − 1 payments there.
 *    O(n · 2^n) time, 2^n memory: 16 people ≈ 1 M steps (a few ms).
 *  - Above the limit: deterministic greedy (largest debt ↔ largest credit),
 *    at most n − 1 payments, labelled `method: 'simplified'` — never claimed
 *    to be minimal.
 *
 * Inputs that don't sum to 0, contain non-integers or repeat a member are
 * rejected (SettlementError) instead of producing a plan that can't balance.
 */

export const EXACT_LIMIT = 16

export type NetBalance = { memberId: string; net: number }
export type Transfer = { from: string; to: string; amount: number }
export type SettlementPlan = {
  transfers: Transfer[]
  /** 'exact' = provably the fewest payments; 'simplified' = greedy fallback (≤ n − 1, maybe not minimal). */
  method: 'exact' | 'simplified'
  /** Sum of all transfer amounts (≠ trip spend). */
  totalTransferred: number
}

export type SettlementErrorCode = 'unbalanced' | 'invalid_amount' | 'duplicate_member'

export class SettlementError extends Error {
  readonly code: SettlementErrorCode
  constructor(code: SettlementErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'SettlementError'
    this.code = code
  }
}

type Entry = { id: string; idx: number; amount: number }

function validate(balances: readonly NetBalance[]): void {
  const seen = new Set<string>()
  let sum = 0
  for (const b of balances) {
    if (!Number.isSafeInteger(b.net)) throw new SettlementError('invalid_amount', `Balance of ${b.memberId} is not a whole number of minor units`)
    if (seen.has(b.memberId)) throw new SettlementError('duplicate_member', `Member ${b.memberId} appears twice`)
    seen.add(b.memberId)
    sum += b.net
    if (!Number.isSafeInteger(sum)) throw new SettlementError('invalid_amount', 'Balances are too large to add up exactly')
  }
  if (sum !== 0) throw new SettlementError('unbalanced', `Balances sum to ${sum}, not 0`)
}

/** Greedy matching inside one set of balances that sums to 0. Deterministic. */
function greedy(entries: readonly Entry[]): Transfer[] {
  // Largest first; equal amounts keep member order.
  const byAmount = (a: Entry, b: Entry) => b.amount - a.amount || a.idx - b.idx
  const creditors = entries.filter((e) => e.amount > 0).map((e) => ({ ...e }))
  const debtors = entries.filter((e) => e.amount < 0).map((e) => ({ ...e, amount: -e.amount }))
  const out: Transfer[] = []
  while (creditors.length && debtors.length) {
    creditors.sort(byAmount)
    debtors.sort(byAmount)
    const c = creditors[0]!
    const d = debtors[0]!
    const pay = Math.min(c.amount, d.amount)
    out.push({ from: d.id, to: c.id, amount: pay })
    c.amount -= pay
    d.amount -= pay
    if (c.amount === 0) creditors.shift()
    if (d.amount === 0) debtors.shift()
  }
  return out
}

/** Splits `entries` (sum 0) into the most disjoint zero-sum groups. Exact; n ≤ EXACT_LIMIT. */
function zeroSumGroups(entries: readonly Entry[]): Entry[][] {
  const n = entries.length
  const size = 1 << n
  const sum = new Float64Array(size) // exact: every partial sum is a safe integer (validated)
  const best = new Int8Array(size)
  for (let mask = 1; mask < size; mask++) {
    const low = mask & -mask
    sum[mask] = sum[mask ^ low]! + entries[31 - Math.clz32(low)]!.amount
    let b = -1
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        const v = best[mask ^ (1 << i)]!
        if (v > b) b = v
      }
    }
    best[mask] = b + (sum[mask] === 0 ? 1 : 0)
  }
  // Walk back from the full set; a zero-sum mask closes a group.
  const groups: Entry[][] = []
  let current: Entry[] = []
  let mask = size - 1
  while (mask) {
    const zero = sum[mask] === 0 ? 1 : 0
    let pick = -1
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i) && best[mask ^ (1 << i)]! + zero === best[mask]) {
        pick = i
        break
      }
    }
    current.push(entries[pick]!)
    mask ^= 1 << pick
    if (sum[mask] === 0) {
      groups.push(current.sort((a, b) => a.idx - b.idx))
      current = []
    }
  }
  return groups
}

/**
 * The settlement plan for `balances` (one entry per member, in member order).
 * Applying the transfers (`from` += amount, `to` −= amount on `net`) brings
 * every balance to exactly 0.
 */
export function settle(balances: readonly NetBalance[], opts: { exactLimit?: number } = {}): SettlementPlan {
  validate(balances)
  const limit = opts.exactLimit ?? EXACT_LIMIT
  const entries: Entry[] = balances.flatMap((b, idx) => (b.net === 0 ? [] : [{ id: b.memberId, idx, amount: b.net }]))
  const exact = entries.length <= limit
  const transfers = exact ? zeroSumGroups(entries).flatMap(greedy) : greedy(entries)
  const order = new Map(balances.map((b, i) => [b.memberId, i]))
  transfers.sort((a, b) => order.get(a.from)! - order.get(b.from)! || order.get(a.to)! - order.get(b.to)!)
  return { transfers, method: exact ? 'exact' : 'simplified', totalTransferred: transfers.reduce((s, t) => s + t.amount, 0) }
}

/** Balances after applying `transfers` (all zero for a valid plan). */
export function applyTransfers(balances: readonly NetBalance[], transfers: readonly Transfer[]): NetBalance[] {
  const net = new Map(balances.map((b) => [b.memberId, b.net]))
  for (const t of transfers) {
    net.set(t.from, (net.get(t.from) ?? 0) + t.amount)
    net.set(t.to, (net.get(t.to) ?? 0) - t.amount)
  }
  return [...net].map(([memberId, n]) => ({ memberId, net: n }))
}

/** Payments the given member makes / receives in a plan. */
export function transfersFor(plan: SettlementPlan, memberId: string): { outgoing: Transfer[]; incoming: Transfer[]; paysTotal: number; receivesTotal: number } {
  const outgoing = plan.transfers.filter((t) => t.from === memberId)
  const incoming = plan.transfers.filter((t) => t.to === memberId)
  return {
    outgoing,
    incoming,
    paysTotal: outgoing.reduce((s, t) => s + t.amount, 0),
    receivesTotal: incoming.reduce((s, t) => s + t.amount, 0),
  }
}
