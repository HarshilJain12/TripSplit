import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { MAX_AMOUNT_MINOR } from './money'
import { equalSplit, equalSplitMembers, exactProgress, remainderOrder, SplitError, validateExact } from './split'

const M = (id: string, joined_at: string) => ({ id, joined_at })

describe('equal split', () => {
  it('case 1 — ₹1,200 among three: 400 each', () => {
    expect(equalSplit(120000, ['a', 'r', 'k'])).toEqual([
      { memberId: 'a', amount: 40000 },
      { memberId: 'r', amount: 40000 },
      { memberId: 'k', amount: 40000 },
    ])
  })

  it('case 2 — ₹100 among three: 33.34, 33.33, 33.33 (remainder to the first in order)', () => {
    expect(equalSplit(10000, ['a', 'r', 'k']).map((x) => x.amount)).toEqual([3334, 3333, 3333])
    expect(equalSplit(10001, ['a', 'r', 'k']).map((x) => x.amount)).toEqual([3334, 3334, 3333])
  })

  it('case 3 — a single-person expense gets the whole amount', () => {
    expect(equalSplit(5000, ['r'])).toEqual([{ memberId: 'r', amount: 5000 }])
  })

  it('the remainder order is (joined_at, id), not input order', () => {
    const members = [M('z', '2026-12-01T10:00:00Z'), M('b', '2026-12-01T09:00:00Z'), M('a', '2026-12-01T10:00:00Z')]
    expect(remainderOrder(members).map((m) => m.id)).toEqual(['b', 'a', 'z'])
    expect(equalSplitMembers(200, members)).toEqual([
      { memberId: 'b', amount: 67 },
      { memberId: 'a', amount: 67 },
      { memberId: 'z', amount: 66 },
    ])
  })

  it('rejects an empty split, duplicates and invalid totals', () => {
    expect(() => equalSplit(100, [])).toThrow(SplitError)
    expect(() => equalSplit(100, ['a', 'a'])).toThrow(SplitError)
    expect(() => equalSplit(0, ['a'])).toThrow(SplitError)
    expect(() => equalSplit(-5, ['a'])).toThrow(SplitError)
    expect(() => equalSplit(1.5, ['a'])).toThrow(SplitError)
    expect(() => equalSplit(MAX_AMOUNT_MINOR + 1, ['a'])).toThrow(SplitError)
    // ₹0.02 can't give three people a positive share.
    expect(() => equalSplit(2, ['a', 'b', 'c'])).toThrow(/amount_too_small/)
    expect(equalSplit(3, ['a', 'b', 'c']).map((x) => x.amount)).toEqual([1, 1, 1])
  })

  it('property: always sums exactly to the total; shares differ by at most 1; deterministic', () => {
    fc.assert(
      fc.property(fc.integer({ min: 40, max: MAX_AMOUNT_MINOR }), fc.integer({ min: 1, max: 40 }), (total, n) => {
        const ids = Array.from({ length: n }, (_, i) => `m${i}`)
        const out = equalSplit(total, ids)
        expect(out.reduce((s, a) => s + a.amount, 0)).toBe(total)
        const amounts = out.map((a) => a.amount)
        expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThanOrEqual(1)
        expect(equalSplit(total, ids)).toEqual(out)
      }),
    )
  })

  it('property: the member split is independent of input order', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 8, max: 10_000_000 }),
        fc.uniqueArray(fc.uuid(), { minLength: 1, maxLength: 8 }),
        fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 8, maxLength: 8 }),
        (total, ids, days) => {
          const members = ids.map((id, i) => M(id, `2026-12-0${days[i]! + 1}T00:00:00Z`))
          const a = equalSplitMembers(total, members)
          const b = equalSplitMembers(total, [...members].reverse())
          expect(b).toEqual(a)
        },
      ),
    )
  })
})

describe('exact split', () => {
  const valid = new Set(['a', 'r', 'k'])

  it('case 6 — 500 + 300 + 400 = ₹1,200 is valid', () => {
    expect(
      validateExact(120000, [
        { memberId: 'a', amount: 50000 },
        { memberId: 'r', amount: 30000 },
        { memberId: 'k', amount: 40000 },
      ], valid),
    ).toEqual({ ok: true })
  })

  it('case 7 — ₹1,199.99 for a ₹1,200 expense is rejected with the difference, never adjusted', () => {
    const allocs = [
      { memberId: 'a', amount: 50000 },
      { memberId: 'r', amount: 30000 },
      { memberId: 'k', amount: 39999 },
    ]
    expect(validateExact(120000, allocs, valid)).toEqual({ ok: false, issues: [{ code: 'sum_mismatch', difference: 1 }] })
    expect(allocs[2]!.amount).toBe(39999)
    expect(validateExact(120000, [{ memberId: 'a', amount: 120001 }], valid)).toEqual({
      ok: false,
      issues: [{ code: 'sum_mismatch', difference: -1 }],
    })
  })

  it('rejects negatives, fractions, duplicates, unknown members and empty splits', () => {
    expect(validateExact(100, [], valid)).toEqual({ ok: false, issues: [{ code: 'no_beneficiaries' }] })
    const r1 = validateExact(100, [{ memberId: 'a', amount: -50 }, { memberId: 'r', amount: 150 }], valid)
    expect(r1.ok).toBe(false)
    expect(!r1.ok && r1.issues).toContainEqual({ code: 'invalid_amount', memberId: 'a' })
    const r2 = validateExact(100, [{ memberId: 'a', amount: 50 }, { memberId: 'a', amount: 50 }], valid)
    expect(!r2.ok && r2.issues).toContainEqual({ code: 'duplicate_beneficiary', memberId: 'a' })
    const r3 = validateExact(100, [{ memberId: 'x', amount: 100 }], valid)
    expect(!r3.ok && r3.issues).toContainEqual({ code: 'unknown_member', memberId: 'x' })
    const r4 = validateExact(100, [{ memberId: 'a', amount: 50.5 }, { memberId: 'r', amount: 49.5 }], valid)
    expect(r4.ok).toBe(false)
    const r5 = validateExact(100, [{ memberId: 'a', amount: 100 }, { memberId: 'r', amount: 0 }], valid)
    expect(!r5.ok && r5.issues).toContainEqual({ code: 'invalid_amount', memberId: 'r' })
  })

  it('live progress shows allocated and remaining', () => {
    expect(exactProgress(120000, [50000, null, 30000])).toEqual({ allocated: 80000, remaining: 40000 })
    expect(exactProgress(120000, [130000])).toEqual({ allocated: 130000, remaining: -10000 })
  })
})
