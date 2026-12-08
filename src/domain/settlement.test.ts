import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { memberBalances, type LedgerExpense } from './ledger'
import { applyTransfers, EXACT_LIMIT, settle, SettlementError, transfersFor, type NetBalance } from './settlement'
import settlementSource from './settlement.ts?raw'
import reportSource from './report.ts?raw'

const nb = (pairs: [string, number][]): NetBalance[] => pairs.map(([memberId, net]) => ({ memberId, net }))
const allZero = (b: NetBalance[], plan: ReturnType<typeof settle>) => applyTransfers(b, plan.transfers).every((x) => x.net === 0)

/** Independent exact minimum (classic backtracking over transfers), for cross-checking n ≤ 8. */
function bruteMin(nets: number[]): number {
  const debt = nets.filter((x) => x !== 0)
  const dfs = (i: number): number => {
    while (i < debt.length && debt[i] === 0) i++
    if (i === debt.length) return 0
    let best = Infinity
    for (let j = i + 1; j < debt.length; j++) {
      if (debt[i]! * debt[j]! < 0) {
        debt[j]! += debt[i]!
        best = Math.min(best, 1 + dfs(i + 1))
        debt[j]! -= debt[i]!
      }
    }
    return best
  }
  return dfs(0)
}

/** Random balances summing to 0. */
const balancesArb = (min: number, max: number) =>
  fc.array(fc.integer({ min: -50_000, max: 50_000 }), { minLength: min - 1, maxLength: max - 1 }).map((xs) => {
    const last = -xs.reduce((s, x) => s + x, 0)
    return nb([...xs, last].map((n, i) => [`m${i}`, n]))
  })

describe('settlement — mandatory cases', () => {
  it('1: no expenses → no payments', () => {
    const b = memberBalances([], ['a', 'b', 'c']).map((x) => ({ memberId: x.memberId, net: x.net }))
    expect(settle(b)).toEqual({ transfers: [], method: 'exact', totalTransferred: 0 })
  })

  it('2: an already balanced group → no payments', () => {
    expect(settle(nb([['a', 0], ['b', 0], ['c', 0]])).transfers).toEqual([])
  })

  it('3: one debtor, one creditor → exactly one payment', () => {
    expect(settle(nb([['a', -50000], ['b', 50000]])).transfers).toEqual([{ from: 'a', to: 'b', amount: 50000 }])
  })

  it('4: Rajasthan — three debtors pay Aman, ₹4,900 moved, everyone ends at 0', () => {
    const b = nb([['aman', 490000], ['riya', -170000], ['karan', -290000], ['neha', -30000]])
    const plan = settle(b)
    expect(plan.transfers).toEqual([
      { from: 'riya', to: 'aman', amount: 170000 },
      { from: 'karan', to: 'aman', amount: 290000 },
      { from: 'neha', to: 'aman', amount: 30000 },
    ])
    expect(plan.method).toBe('exact')
    expect(plan.totalTransferred).toBe(490000)
    expect(allZero(b, plan)).toBe(true)
    expect(transfersFor(plan, 'aman')).toMatchObject({ paysTotal: 0, receivesTotal: 490000 })
    expect(transfersFor(plan, 'neha')).toMatchObject({ paysTotal: 30000, receivesTotal: 0 })
  })

  it('5: one debtor, several creditors → pays exactly their debt', () => {
    const b = nb([['a', -90000], ['b', 20000], ['c', 30000], ['d', 40000]])
    const plan = settle(b)
    expect(plan.transfers).toHaveLength(3)
    expect(transfersFor(plan, 'a').paysTotal).toBe(90000)
    expect(allZero(b, plan)).toBe(true)
  })

  it('6: several debtors and creditors reconcile', () => {
    const b = nb([['a', 30000], ['b', -10000], ['c', 25000], ['d', -45000], ['e', 0]])
    const plan = settle(b)
    expect(allZero(b, plan)).toBe(true)
    expect(plan.transfers.length).toBe(bruteMin(b.map((x) => x.net)))
  })

  it('7: circular debts A→B→C→A ₹100 each → nets are 0 → no payments', () => {
    // A owes B, B owes C, C owes A (each ₹100): everyone paid 100 and consumed 100.
    const ledger: LedgerExpense[] = [
      { id: '1', amount_minor: 10000, paid_by: 'B', deleted_at: null, stop_id: null, leg_id: null, allocations: [{ member_id: 'A', amount_minor: 10000 }] },
      { id: '2', amount_minor: 10000, paid_by: 'C', deleted_at: null, stop_id: null, leg_id: null, allocations: [{ member_id: 'B', amount_minor: 10000 }] },
      { id: '3', amount_minor: 10000, paid_by: 'A', deleted_at: null, stop_id: null, leg_id: null, allocations: [{ member_id: 'C', amount_minor: 10000 }] },
    ]
    const b = memberBalances(ledger, ['A', 'B', 'C']).map((x) => ({ memberId: x.memberId, net: x.net }))
    expect(b.every((x) => x.net === 0)).toBe(true)
    expect(settle(b).transfers).toEqual([])
  })

  it('8: transitive A owes B ₹500, B owes C ₹500 → A pays C directly', () => {
    const ledger: LedgerExpense[] = [
      { id: '1', amount_minor: 50000, paid_by: 'B', deleted_at: null, stop_id: null, leg_id: null, allocations: [{ member_id: 'A', amount_minor: 50000 }] },
      { id: '2', amount_minor: 50000, paid_by: 'C', deleted_at: null, stop_id: null, leg_id: null, allocations: [{ member_id: 'B', amount_minor: 50000 }] },
    ]
    const b = memberBalances(ledger, ['A', 'B', 'C']).map((x) => ({ memberId: x.memberId, net: x.net }))
    expect(settle(b).transfers).toEqual([{ from: 'A', to: 'C', amount: 50000 }])
  })

  it('9: individual paise reconcile exactly', () => {
    const b = nb([['a', 3334], ['b', -3333], ['c', -1], ['d', 1], ['e', -1]])
    const plan = settle(b)
    expect(allZero(b, plan)).toBe(true)
    expect(plan.transfers.every((t) => Number.isInteger(t.amount) && t.amount > 0)).toBe(true)
  })

  it('10: a member who left keeps their debt in the plan', () => {
    // Neha left after the scooter ride; her stored allocation still counts.
    const ledger: LedgerExpense[] = [
      {
        id: 'c',
        amount_minor: 120000,
        paid_by: 'karan',
        deleted_at: null,
        stop_id: null,
        leg_id: 'leg',
        allocations: ['aman', 'riya', 'karan', 'neha'].map((m) => ({ member_id: m, amount_minor: 30000 })),
      },
    ]
    const b = memberBalances(ledger, ['aman', 'riya', 'karan', 'neha']).map((x) => ({ memberId: x.memberId, net: x.net }))
    const plan = settle(b)
    expect(transfersFor(plan, 'neha').paysTotal).toBe(30000)
    expect(allZero(b, plan)).toBe(true)
  })

  it('11: estimates never reach settlement (no estimate input, no est_cost in the code)', () => {
    expect(settlementSource).not.toMatch(/est_cost|estimate/i)
    // report.ts keeps estimates in estimateScopes only; no total reads them.
    expect(reportSource.match(/est_cost/g) ?? []).toHaveLength(0)
  })

  it('12: balances that do not sum to 0 are rejected', () => {
    expect(() => settle(nb([['a', 100], ['b', -99]]))).toThrow(SettlementError)
    try {
      settle(nb([['a', 100], ['b', -99]]))
    } catch (e) {
      expect((e as SettlementError).code).toBe('unbalanced')
    }
    expect(() => settle(nb([['a', 0.5], ['b', -0.5]]))).toThrow(/whole number/)
    expect(() => settle(nb([['a', 1], ['a', -1]]))).toThrow(/twice/)
  })

  it('13: identical input → identical output, every time', () => {
    const b = nb([['a', 70000], ['b', -20000], ['c', -50000], ['d', 30000], ['e', -30000]])
    const first = JSON.stringify(settle(b))
    for (let i = 0; i < 20; i++) expect(JSON.stringify(settle(b))).toBe(first)
  })

  it('14: exact beats largest-to-largest greedy (800/700/500 vs −1200/−800)', () => {
    const b = nb([['c800', 80000], ['c700', 70000], ['c500', 50000], ['d1200', -120000], ['d800', -80000]])
    const greedyOnly = settle(b, { exactLimit: 0 })
    expect(greedyOnly.method).toBe('simplified')
    expect(greedyOnly.transfers).toHaveLength(4)
    const plan = settle(b)
    expect(plan.method).toBe('exact')
    expect(plan.transfers).toHaveLength(3)
    expect(plan.transfers).toContainEqual({ from: 'd800', to: 'c800', amount: 80000 })
    expect(plan.transfers).toContainEqual({ from: 'd1200', to: 'c700', amount: 70000 })
    expect(plan.transfers).toContainEqual({ from: 'd1200', to: 'c500', amount: 50000 })
    expect(allZero(b, plan)).toBe(true)
  })

  it('15: large groups fall back to a bounded greedy plan that still reconciles', () => {
    const n = 200
    const pairs: [string, number][] = Array.from({ length: n - 1 }, (_, i) => [`m${i}`, ((i * 7919) % 20001) - 10000])
    pairs.push(['last', -pairs.reduce((s, [, v]) => s + v, 0)])
    const b = nb(pairs)
    const t0 = performance.now()
    const plan = settle(b)
    expect(performance.now() - t0).toBeLessThan(1000)
    expect(plan.method).toBe('simplified')
    expect(plan.transfers.length).toBeLessThanOrEqual(b.filter((x) => x.net !== 0).length - 1)
    expect(allZero(b, plan)).toBe(true)
  })

  it(`the exact path stays fast at its limit (${EXACT_LIMIT} non-zero members)`, () => {
    const pairs: [string, number][] = Array.from({ length: EXACT_LIMIT - 1 }, (_, i) => [`m${i}`, (i % 2 ? -1 : 1) * (1000 + i * 37)])
    pairs.push(['last', -pairs.reduce((s, [, v]) => s + v, 0)])
    const t0 = performance.now()
    const plan = settle(nb(pairs))
    expect(performance.now() - t0).toBeLessThan(2000)
    expect(plan.method).toBe('exact')
    expect(allZero(nb(pairs), plan)).toBe(true)
  })
})

describe('settlement — properties', () => {
  it('exact plan = brute-force minimum (n ≤ 8)', () => {
    fc.assert(
      fc.property(balancesArb(2, 8), (b) => {
        expect(settle(b).transfers.length).toBe(bruteMin(b.map((x) => x.net)))
      }),
      { numRuns: 300 },
    )
  })

  it('every plan zeroes all balances, has positive amounts, no self-payment, only known members', () => {
    fc.assert(
      fc.property(balancesArb(1, 24), fc.boolean(), (b, forceGreedy) => {
        const plan = settle(b, forceGreedy ? { exactLimit: 0 } : {})
        const ids = new Set(b.map((x) => x.memberId))
        for (const t of plan.transfers) {
          expect(t.amount).toBeGreaterThan(0)
          expect(Number.isSafeInteger(t.amount)).toBe(true)
          expect(t.from).not.toBe(t.to)
          expect(ids.has(t.from) && ids.has(t.to)).toBe(true)
        }
        expect(allZero(b, plan)).toBe(true)
        expect(plan.transfers.length).toBeLessThanOrEqual(Math.max(0, b.filter((x) => x.net !== 0).length - 1))
      }),
      { numRuns: 300 },
    )
  })

  it('the number of payments does not depend on input order', () => {
    fc.assert(
      fc.property(balancesArb(2, 9), (b) => {
        const reversed = [...b].reverse()
        expect(settle(reversed).transfers.length).toBe(settle(b).transfers.length)
      }),
      { numRuns: 200 },
    )
  })
})
