import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import ledgerSource from './ledger.ts?raw'
import splitSource from './split.ts?raw'
import { budgetSummary, compareEstimate, contextTotals, groupTotal, memberBalances, reconcile, totalSpend, type LedgerExpense } from './ledger'
import { equalSplit } from './split'

let seq = 0
/** An expense whose allocations are an equal split among `among` (stored rows, like the database). */
function exp(amount: number, paidBy: string, among: string[], extra: Partial<LedgerExpense> = {}): LedgerExpense {
  return {
    id: `e${++seq}`,
    amount_minor: amount,
    paid_by: paidBy,
    deleted_at: null,
    stop_id: null,
    leg_id: null,
    allocations: equalSplit(amount, among).map((a) => ({ member_id: a.memberId, amount_minor: a.amount })),
    ...extra,
  }
}
const byId = (bs: ReturnType<typeof memberBalances>) => Object.fromEntries(bs.map((b) => [b.memberId, b]))

describe('balances: paid − consumed', () => {
  it('case 4 — payer included: Aman pays ₹1,200 for A/R/K → +800, −400, −400', () => {
    const b = byId(memberBalances([exp(120000, 'aman', ['aman', 'riya', 'karan'])], ['aman', 'riya', 'karan']))
    expect(b.aman).toEqual({ memberId: 'aman', paid: 120000, consumed: 40000, net: 80000 })
    expect(b.riya!.net).toBe(-40000)
    expect(b.karan!.net).toBe(-40000)
  })

  it('case 5 — payer excluded: Aman pays ₹1,200 for Riya and Karan only → +1200, −600, −600', () => {
    const b = byId(memberBalances([exp(120000, 'aman', ['riya', 'karan'])], ['aman', 'riya', 'karan']))
    expect(b.aman).toEqual({ memberId: 'aman', paid: 120000, consumed: 0, net: 120000 })
    expect(b.riya!.net).toBe(-60000)
    expect(b.karan!.net).toBe(-60000)
  })

  it('a single-person expense paid by that person nets to zero (own share never owed to self)', () => {
    const b = byId(memberBalances([exp(5000, 'riya', ['riya'])], ['aman', 'riya']))
    expect(b.riya).toEqual({ memberId: 'riya', paid: 5000, consumed: 5000, net: 0 })
    expect(b.aman!.net).toBe(0)
  })

  it('case 10 — contextual partial: paragliding ₹6,000 for Aman and Karan only; Riya unaffected', () => {
    const b = byId(memberBalances([exp(600000, 'karan', ['aman', 'karan'])], ['aman', 'riya', 'karan']))
    expect(b.riya).toEqual({ memberId: 'riya', paid: 0, consumed: 0, net: 0 })
    expect(b.aman!.net).toBe(-300000)
    expect(b.karan!.net).toBe(300000)
  })

  it('deleted expenses are ignored; left members and ledger-only ids are kept', () => {
    const e1 = exp(1000, 'aman', ['aman', 'gone'])
    const e2 = { ...exp(9999, 'riya', ['aman']), deleted_at: '2026-12-08T00:00:00Z' }
    const b = memberBalances([e1, e2], ['aman', 'riya'])
    expect(b.map((x) => x.memberId)).toEqual(['aman', 'riya', 'gone'])
    expect(byId(b).riya!.paid).toBe(0)
    expect(totalSpend([e1, e2])).toBe(1000)
  })

  it('case 13 — historical stability: balances come from STORED rows, not the current member list', () => {
    const dinner = exp(240000, 'riya', ['aman', 'riya', 'karan'])
    const before = byId(memberBalances([dinner], ['aman', 'riya', 'karan']))
    // Neha joins later: the stored allocation rows are unchanged, so nothing moves.
    const after = byId(memberBalances([dinner], ['aman', 'riya', 'karan', 'neha']))
    expect(after.aman).toEqual(before.aman)
    expect(after.riya).toEqual(before.riya)
    expect(after.neha).toEqual({ memberId: 'neha', paid: 0, consumed: 0, net: 0 })
  })
})

describe('demo: Rajasthan Trip', () => {
  const members = ['aman', 'riya', 'karan', 'neha']
  const A = exp(900000, 'aman', ['aman', 'riya', 'karan'], { stop_id: 'hotel' }) // hotel advance
  const B = exp(240000, 'riya', ['aman', 'riya', 'karan'], { stop_id: 'dinner' }) // Day 2 dinner
  const C = exp(120000, 'karan', ['aman', 'riya', 'karan', 'neha'], { leg_id: 'scooter' }) // Day 4 scooter

  it('allocations are 3,000 / 800 / 300 each', () => {
    expect(A.allocations.map((a) => a.amount_minor)).toEqual([300000, 300000, 300000])
    expect(B.allocations.map((a) => a.amount_minor)).toEqual([80000, 80000, 80000])
    expect(C.allocations.map((a) => a.amount_minor)).toEqual([30000, 30000, 30000, 30000])
  })

  it('matches the expected ledger exactly', () => {
    const b = memberBalances([A, B, C], members)
    expect(totalSpend([A, B, C])).toBe(1260000)
    expect(byId(b)).toEqual({
      aman: { memberId: 'aman', paid: 900000, consumed: 410000, net: 490000 },
      riya: { memberId: 'riya', paid: 240000, consumed: 410000, net: -170000 },
      karan: { memberId: 'karan', paid: 120000, consumed: 410000, net: -290000 },
      neha: { memberId: 'neha', paid: 0, consumed: 30000, net: -30000 },
    })
    expect(reconcile([A, B, C], b)).toMatchObject({ ok: true, total: 1260000, paid: 1260000, consumed: 1260000, netSum: 0 })
  })

  it('case 14 — a ₹15,000 estimate changes no actual total and no balance', () => {
    const before = memberBalances([A, B, C], members)
    const withEstimate = [{ ...A, est_cost_minor: 1500000 } as LedgerExpense, B, C]
    expect(memberBalances(withEstimate, members)).toEqual(before)
    expect(totalSpend(withEstimate)).toBe(1260000)
    const s = budgetSummary(null, [1500000], totalSpend([A, B, C]))
    expect(s).toMatchObject({ estimates: 1500000, actual: 1260000, budget: null, remaining: null, utilisationPct: null })
  })

  it('context totals split by stop / journey / general without double counting', () => {
    const G = exp(5000, 'aman', ['aman'])
    const t = contextTotals([A, B, C, G])
    expect(t.stops.get('hotel')).toEqual({ total: 900000, count: 1 })
    expect(t.legs.get('scooter')).toEqual({ total: 120000, count: 1 })
    expect(t.general).toEqual({ total: 5000, count: 1 })
    const parts = [...t.stops.values(), ...t.legs.values(), t.general].reduce((s, x) => s + x.total, 0)
    expect(parts).toBe(totalSpend([A, B, C, G]))
    // A collapsed group of hotel + dinner with no internal journey expense:
    expect(groupTotal(t, ['hotel', 'dinner'], ['scooter-not-internal'])).toEqual({ total: 1140000, count: 2 })
    expect(groupTotal(t, ['nothing-here'], [])).toBeNull()
  })
})

describe('estimates and budget', () => {
  it('compares an estimate with actuals: ₹800 below estimate', () => {
    expect(compareEstimate(300000, 220000)).toEqual({ kind: 'below', estimate: 300000, actual: 220000, difference: 80000 })
    expect(compareEstimate(300000, 350000)).toEqual({ kind: 'above', estimate: 300000, actual: 350000, difference: 50000 })
    expect(compareEstimate(300000, 300000)).toMatchObject({ kind: 'equal', difference: 0 })
    expect(compareEstimate(null, 100)).toEqual({ kind: 'no_estimate' })
    expect(compareEstimate(500, null)).toEqual({ kind: 'no_actual', estimate: 500 })
  })

  it('budget summary: remaining, integer utilisation, overrun, and no % without a budget', () => {
    expect(budgetSummary(2000000, [1500000, null, 200000], 1260000)).toEqual({
      budget: 2000000,
      estimates: 1700000,
      actual: 1260000,
      remaining: 740000,
      utilisationPct: 63,
      over: false,
    })
    expect(budgetSummary(1000000, [], 1260000)).toMatchObject({ remaining: -260000, utilisationPct: 126, over: true, estimates: null })
    expect(budgetSummary(0, [], 100)).toMatchObject({ utilisationPct: null, over: true })
    expect(budgetSummary(null, [], 100)).toMatchObject({ remaining: null, utilisationPct: null, over: false })
  })

  it('estimates are structurally outside the money path: the ledger module never reads est_cost', () => {
    const code = ledgerSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    expect(code).not.toMatch(/est_cost/)
    expect(splitSource).not.toMatch(/est_cost/)
  })
})

describe('property: reconciliation invariants', () => {
  const ids = ['a', 'b', 'c', 'd', 'e']
  const arbExpense = fc
    .record({
      amount: fc.integer({ min: 5, max: 50_000_000 }),
      payer: fc.constantFrom(...ids),
      among: fc.subarray(ids, { minLength: 1 }),
      deleted: fc.boolean(),
    })
    .map(({ amount, payer, among, deleted }) => ({ ...exp(amount, payer, among), deleted_at: deleted ? 'x' : null }))

  it('Σpaid = Σconsumed = total and Σnet = 0, independent of expense order', () => {
    fc.assert(
      fc.property(fc.array(arbExpense, { maxLength: 30 }), (es) => {
        const b = memberBalances(es, ids)
        const check = reconcile(es, b)
        expect(check.ok).toBe(true)
        expect(check.netSum).toBe(0)
        expect(byId(memberBalances([...es].reverse(), ids))).toEqual(byId(b))
      }),
    )
  })

  it('case 20 — a corrupted allocation set is caught', () => {
    const bad = exp(1000, 'a', ['a', 'b'])
    const broken = { ...bad, allocations: [{ member_id: 'a', amount_minor: 500 }, { member_id: 'b', amount_minor: 499 }] }
    const check = reconcile([broken], memberBalances([broken], ids))
    expect(check.ok).toBe(false)
    expect(check.badExpenseIds).toEqual([broken.id])
  })
})
