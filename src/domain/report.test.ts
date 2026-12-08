import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { budgetSummary, memberBalances } from './ledger'
import {
  categoryBreakdown,
  CATEGORY_ORDER,
  dailySpend,
  estimateScopes,
  formatBp,
  journeyOutline,
  shareBp,
  tripRecap,
  type Category,
  type ReportExpense,
} from './report'
import { buildRouteModel, type Leg, type RouteSection, type Stop } from './route'
import { settle } from './settlement'

const IST = 'Asia/Kolkata'
const trip = { startDate: '2026-12-05', endDate: '2026-12-10', tz: IST }

function ex(id: string, amount: number, category: Category, occurred_at: string, paid_by = 'aman', split: string[] = ['aman'], extra: Partial<ReportExpense> = {}): ReportExpense {
  const base = Math.floor(amount / split.length)
  const r = amount % split.length
  return {
    id,
    amount_minor: amount,
    paid_by,
    deleted_at: null,
    stop_id: null,
    leg_id: null,
    category,
    occurred_at,
    allocations: split.map((m, i) => ({ member_id: m, amount_minor: base + (i < r ? 1 : 0) })),
    ...extra,
  }
}

/** The Rajasthan demo ledger (₹, in paise). */
const rajasthan: ReportExpense[] = [
  ex('A', 900000, 'stay', '2026-11-20T10:00:00+05:30', 'aman', ['aman', 'riya', 'karan']),
  ex('B', 240000, 'food', '2026-12-06T20:00:00+05:30', 'riya', ['aman', 'riya', 'karan']),
  ex('C', 120000, 'transport', '2026-12-08T11:00:00+05:30', 'karan', ['aman', 'riya', 'karan', 'neha']),
]

describe('percentages', () => {
  it('basis points are exact and floored, null for an empty total', () => {
    expect(shareBp(1, 3)).toBe(3333)
    expect(formatBp(shareBp(1, 3))).toBe('33.3%')
    expect(formatBp(shareBp(900000, 1260000))).toBe('71.4%')
    expect(shareBp(5, 0)).toBeNull()
    expect(formatBp(null)).toBe('—')
    expect(formatBp(10000)).toBe('100.0%')
  })
})

describe('category breakdown', () => {
  it('Rajasthan: stay 9,000 / food 2,400 / transport 1,200 = 12,600', () => {
    const { total, rows } = categoryBreakdown(rajasthan)
    expect(total).toBe(1260000)
    expect(rows.map((r) => r.category)).toEqual([...CATEGORY_ORDER])
    expect(Object.fromEntries(rows.map((r) => [r.category, r.total]))).toEqual({
      stay: 900000,
      food: 240000,
      transport: 120000,
      activities: 0,
      shopping: 0,
      other: 0,
    })
  })

  it('deleted expenses are excluded', () => {
    const withDeleted = [...rajasthan, ex('D', 50000, 'food', '2026-12-07T10:00:00+05:30', 'aman', ['aman'], { deleted_at: '2026-12-07T11:00:00Z' })]
    expect(categoryBreakdown(withDeleted).total).toBe(1260000)
    expect(categoryBreakdown(withDeleted).rows.find((r) => r.category === 'food')!.count).toBe(1)
  })

  it('rows always sum to the total (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 1, max: 10_000_000 }), fc.constantFrom(...CATEGORY_ORDER), fc.boolean()), { maxLength: 40 }),
        (xs) => {
          const exps = xs.map(([a, c, del], i) => ex(`e${i}`, a, c, '2026-12-06T10:00:00Z', 'a', ['a'], { deleted_at: del ? '2026-12-06T11:00:00Z' : null }))
          const { total, rows } = categoryBreakdown(exps)
          expect(rows.reduce((s, r) => s + r.total, 0)).toBe(total)
          expect(total).toBe(exps.filter((e) => !e.deleted_at).reduce((s, e) => s + e.amount_minor, 0))
        },
      ),
    )
  })
})

describe('day-wise spend', () => {
  it('Rajasthan: hotel paid in November sits in "before", every planned day is present', () => {
    const { total, buckets } = dailySpend(rajasthan, trip)
    expect(total).toBe(1260000)
    expect(buckets[0]).toMatchObject({ kind: 'before', total: 900000, count: 1, cumulative: 900000 })
    const days = buckets.filter((b) => b.kind === 'day')
    expect(days.map((d) => d.day)).toEqual([1, 2, 3, 4, 5, 6])
    expect(days.find((d) => d.dayKey === '2026-12-06')!.total).toBe(240000)
    expect(days.find((d) => d.dayKey === '2026-12-08')!.total).toBe(120000)
    expect(days.find((d) => d.dayKey === '2026-12-07')!.total).toBe(0)
    expect(buckets[buckets.length - 1]!.cumulative).toBe(total)
  })

  it('uses the trip timezone (23:30 IST on day 1 is day 1, not day 0 in UTC terms)', () => {
    const late = ex('x', 100, 'food', '2026-12-05T18:00:00Z') // 23:30 IST, 5 Dec
    const early = ex('y', 200, 'food', '2026-12-04T19:00:00Z') // 00:30 IST, 5 Dec
    const { buckets } = dailySpend([late, early], trip)
    expect(buckets.find((b) => b.dayKey === '2026-12-05')).toMatchObject({ total: 300, count: 2 })
    expect(buckets.some((b) => b.kind === 'before')).toBe(false)
  })

  it('money after the last day goes to "after", never dropped; deleted excluded', () => {
    const xs = [ex('a', 500, 'other', '2026-12-12T10:00:00+05:30'), ex('b', 700, 'other', '2026-12-06T10:00:00+05:30', 'aman', ['aman'], { deleted_at: 'x' })]
    const { total, buckets } = dailySpend(xs, trip)
    expect(total).toBe(500)
    expect(buckets[buckets.length - 1]).toMatchObject({ kind: 'after', total: 500, cumulative: 500 })
  })

  it('buckets always reconcile to the total (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 1, max: 1_000_000 }), fc.integer({ min: Date.parse('2026-11-01T00:00:00Z'), max: Date.parse('2026-12-31T00:00:00Z') })), {
          maxLength: 30,
        }),
        (xs) => {
          const exps = xs.map(([a, t], i) => ex(`e${i}`, a, 'food', new Date(t).toISOString()))
          const { total, buckets } = dailySpend(exps, trip)
          expect(buckets.reduce((s, b) => s + b.total, 0)).toBe(total)
          expect(buckets.reduce((s, b) => s + b.count, 0)).toBe(exps.length)
          if (buckets.length) expect(buckets[buckets.length - 1]!.cumulative).toBe(total)
        },
      ),
    )
  })
})

describe('estimates vs actual', () => {
  it('only estimated items are compared; missing actuals are counted, not treated as 0 spend', () => {
    const rows = estimateScopes([
      { scope: 'stays', estimate: 1500000, actual: 900000 },
      { scope: 'journeys', estimate: 200000, actual: null },
      { scope: 'journeys', estimate: 100000, actual: 120000 },
      { scope: 'places', estimate: null, actual: 5000 },
    ])
    expect(rows).toEqual([
      { scope: 'journeys', items: 2, estimated: 300000, linkedActual: 120000, withoutActual: 1 },
      { scope: 'stays', items: 1, estimated: 1500000, linkedActual: 900000, withoutActual: 0 },
    ])
  })

  it('estimates never change actual totals, balances or settlement', () => {
    const withEstimates = rajasthan.map((e) => ({ ...e, est_cost_minor: 999999 }))
    expect(categoryBreakdown(withEstimates).total).toBe(categoryBreakdown(rajasthan).total)
    expect(dailySpend(withEstimates, trip).total).toBe(1260000)
  })
})

describe('Rajasthan demo — end to end through the domain', () => {
  it('balances, settlement and budget match the brief', () => {
    const members = ['aman', 'riya', 'karan', 'neha']
    const bal = memberBalances(rajasthan, members)
    expect(Object.fromEntries(bal.map((b) => [b.memberId, b.net]))).toEqual({ aman: 490000, riya: -170000, karan: -290000, neha: -30000 })
    const plan = settle(bal.map((b) => ({ memberId: b.memberId, net: b.net })))
    expect(plan.transfers).toEqual([
      { from: 'riya', to: 'aman', amount: 170000 },
      { from: 'karan', to: 'aman', amount: 290000 },
      { from: 'neha', to: 'aman', amount: 30000 },
    ])
    expect(plan.totalTransferred).toBe(490000)
    const budget = budgetSummary(1500000, [], categoryBreakdown(rajasthan).total)
    expect(budget).toMatchObject({ remaining: 240000, utilisationPct: 84 })
  })
})

// ----------------------------------------------------------------- recap ----

let seq = 0
function stop(name: string, key: string, section: RouteSection, extra: Partial<Stop> = {}): Stop {
  return {
    id: `s-${name}`,
    trip_id: 't',
    name,
    node_type: 'location_group',
    subtype: null,
    section,
    anchor: null,
    order_key: key,
    arrival_at: null,
    departure_at: null,
    arrival_time_tbd: false,
    departure_time_tbd: false,
    schedule_tentative: false,
    participant_mode: 'all',
    participant_ids: [],
    notes: null,
    status: 'planned',
    version: 1,
    group_id: null,
    ...extra,
  }
}
const leg = (from: Stop, to: Stop, mode: Leg['mode']): Leg => ({
  id: `l-${++seq}`,
  trip_id: 't',
  from_stop_id: from.id,
  to_stop_id: to.id,
  mode,
  departure_at: null,
  arrival_at: null,
  departure_time_tbd: false,
  arrival_time_tbd: false,
  participant_mode: 'all',
  participant_ids: [],
  notes: null,
  version: 1,
})

describe('travel recap and outline', () => {
  const delhi = stop('Delhi', 'V', 'departure', { anchor: 'origin', status: 'done' })
  const jaipur = stop('Jaipur', 'k', 'exploration', { anchor: 'destination', status: 'done', group_id: 'g' })
  const fort = stop('Amber Fort', 'm', 'exploration', { node_type: 'activity', status: 'done', group_id: 'g' })
  const bazaar = stop('Bazaar', 'n', 'exploration', { node_type: 'activity', status: 'skipped', group_id: 'g' })
  const home = stop('Delhi ', 'z', 'return', { anchor: 'return' })
  const model = buildRouteModel({
    stops: [delhi, jaipur, fort, bazaar, home],
    legs: [leg(delhi, jaipur, 'train'), leg(jaipur, fort, 'car'), leg(fort, bazaar, 'unspecified'), leg(bazaar, home, 'train')],
    groups: [{ id: 'g', trip_id: 't', name: 'Jaipur', notes: null, version: 1 }],
  })

  it('counts stops, activities, groups and planned modes (unspecified kept separate)', () => {
    const r = tripRecap(model, { ...trip, startedAt: '2026-12-05T06:00:00Z', closedAt: '2026-12-10T15:00:00Z' })
    expect(r).toEqual({
      plannedDays: 6,
      actualDays: 6,
      stops: 5,
      completedStops: 3,
      skippedStops: 1,
      activities: 2,
      completedActivities: 1,
      groups: 1,
      plannedModes: [
        { mode: 'train', legs: 2 },
        { mode: 'car', legs: 1 },
      ],
      undecidedLegs: 1,
    })
    expect(tripRecap(model, { ...trip, startedAt: null, closedAt: null }).actualDays).toBeNull()
  })

  it('outlines the journey per chapter with the onward mode', () => {
    const outline = journeyOutline(model)
    expect(outline.map((o) => o.section)).toEqual(['departure', 'exploration', 'return'])
    expect(outline[0]!.steps).toEqual([{ label: 'Delhi', kind: 'stop', size: 1, modeToNext: 'train' }])
    expect(outline[1]!.steps).toEqual([{ label: 'Jaipur', kind: 'group', size: 3, modeToNext: 'train' }])
    expect(outline[2]!.steps[0]!.modeToNext).toBeNull()
  })
})
