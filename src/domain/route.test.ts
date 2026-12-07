import { describe, expect, it } from 'vitest'
import {
  allowedSections,
  buildRouteModel,
  canDeleteStop,
  checkMove,
  compareOrderKeys,
  insertSectionOptions,
  itinerary,
  legHasInfo,
  sortStops,
  type Leg,
  type RouteSection,
  type Stop,
  type StopType,
} from './route'
import { boundsOf, computeLayout, GAP_X, NODE_W, offsetFor, REGION_GAP, REGION_PAD_X } from './layout'

let seq = 0
function stop(name: string, key: string, section: RouteSection, extra: Partial<Stop> = {}): Stop {
  return {
    id: `s-${name}`,
    trip_id: 't',
    name,
    node_type: 'location_group' as StopType,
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
function leg(from: Stop, to: Stop, extra: Partial<Leg> = {}): Leg {
  return {
    id: `l-${++seq}`,
    trip_id: 't',
    from_stop_id: from.id,
    to_stop_id: to.id,
    mode: 'unspecified',
    departure_at: null,
    arrival_at: null,
    participant_mode: 'all',
    participant_ids: [],
    departure_time_tbd: false,
    arrival_time_tbd: false,
    notes: null,
    version: 1,
    ...extra,
  }
}

const origin = stop('Patna', 'V', 'departure', { anchor: 'origin' })
const delhi = stop('Delhi', 'Vk', 'departure')
const manali = stop('Manali', 'k', 'exploration', { anchor: 'destination' })
const solang = stop('Solang', 'q', 'exploration', { node_type: 'activity' })
const home = stop('Patna ', 'z', 'return', { anchor: 'return' })
const all = [origin, delhi, manali, solang, home]
const legs = [leg(origin, delhi), leg(delhi, manali), leg(manali, solang), leg(solang, home)]

describe('order keys', () => {
  it('compare by code point, not by locale', () => {
    // localeCompare would put 'a' before 'B'; the database "C" collation (and this) does not.
    expect(compareOrderKeys('B', 'a')).toBe(-1)
    expect('B'.localeCompare('a')).toBe(1)
    expect(compareOrderKeys('Z', 'a')).toBe(-1)
    expect(compareOrderKeys('9', 'A')).toBe(-1)
    expect(compareOrderKeys('a', 'a')).toBe(0)
    expect(compareOrderKeys('V', 'Vk')).toBe(-1)
  })

  it('sorts shuffled input into itinerary order regardless of input order or drawn position', () => {
    const shuffled = [home, solang, origin, manali, delhi]
    expect(sortStops(shuffled).map((s) => s.name)).toEqual(['Patna', 'Delhi', 'Manali', 'Solang', 'Patna '])
    // reversed input gives the same result
    expect(sortStops([...shuffled].reverse()).map((s) => s.id)).toEqual(sortStops(shuffled).map((s) => s.id))
  })
})

describe('route model', () => {
  it('links stops through legs and groups them into the three sections', () => {
    const m = buildRouteModel({ stops: [...all].reverse(), legs })
    expect(m.problems).toEqual([])
    expect(m.sections.map((s) => [s.section, s.stops.map((x) => x.name)])).toEqual([
      ['departure', ['Patna', 'Delhi']],
      ['exploration', ['Manali', 'Solang']],
      ['return', ['Patna ']],
    ])
    expect(m.legAfter.get(origin.id)?.to_stop_id).toBe(delhi.id)
    expect(m.legBefore.get(home.id)?.from_stop_id).toBe(solang.id)
    expect(itinerary(m).map((i) => !!i.legAfter)).toEqual([true, true, true, true, false])
  })

  it('reports a broken chain instead of silently trusting it', () => {
    expect(buildRouteModel({ stops: all, legs: legs.slice(1) }).problems.length).toBeGreaterThan(0)
    expect(buildRouteModel({ stops: all, legs: [...legs, leg(origin, solang)] }).problems.length).toBeGreaterThan(0)
  })

  it('detects whether a leg carries information worth keeping', () => {
    expect(legHasInfo(leg(origin, delhi))).toBe(false)
    expect(legHasInfo(leg(origin, delhi, { mode: 'train' }))).toBe(true)
    expect(legHasInfo(leg(origin, delhi, { notes: '  ' }))).toBe(false)
    expect(legHasInfo(leg(origin, delhi, { notes: 'PNR 123' }))).toBe(true)
    expect(legHasInfo(leg(origin, delhi, { departure_at: '2026-12-01T10:00:00Z' }))).toBe(true)
  })
})

describe('move / section rules (mirror the database)', () => {
  const m = buildRouteModel({ stops: all, legs })

  it('anchors never move or get deleted', () => {
    expect(checkMove(m, origin.id, 'later').ok).toBe(false)
    expect(checkMove(m, manali.id, 'earlier').ok).toBe(false)
    expect(canDeleteStop(manali).ok).toBe(false)
    expect(canDeleteStop(delhi).ok).toBe(true)
  })

  it('cannot displace the origin or return endpoints', () => {
    expect(checkMove(m, delhi.id, 'earlier').ok).toBe(false) // would pass the origin
    expect(checkMove(m, solang.id, 'later').ok).toBe(false) // would pass the return
  })

  it('a stop adopts the neighbour\'s section when crossing a boundary', () => {
    const r = checkMove(m, delhi.id, 'later') // swap with the destination
    expect(r).toEqual({ ok: true, section: 'exploration' })
    expect(checkMove(m, solang.id, 'earlier')).toEqual({ ok: true, section: 'exploration' })
  })

  it('offers only monotonic sections', () => {
    expect(allowedSections(m, delhi.id)).toEqual(['departure', 'exploration'])
    expect(allowedSections(m, solang.id)).toEqual(['exploration', 'return'])
    expect(allowedSections(m, origin.id)).toEqual([])
    expect(insertSectionOptions(m, origin.id)).toEqual(['departure'])
    expect(insertSectionOptions(m, delhi.id)).toEqual(['departure', 'exploration'])
    expect(insertSectionOptions(m, home.id)).toEqual([])
  })
})

describe('canvas layout', () => {
  const m = buildRouteModel({ stops: all, legs })

  it('places stops left to right in itinerary order with uniform spacing', () => {
    const { slots } = computeLayout(m.items)
    const xs = m.stops.map((s) => slots.get(s.id)!.x)
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBe(NODE_W + GAP_X)
  })

  it('region widths follow their content and never overlap', () => {
    const { regions } = computeLayout(m.items)
    expect(regions.map((r) => r.count)).toEqual([2, 2, 1])
    expect(regions[0]!.width).toBe(REGION_PAD_X * 2 + 2 * NODE_W + GAP_X)
    expect(regions[2]!.width).toBe(REGION_PAD_X * 2 + NODE_W)
    for (let i = 1; i < regions.length; i++) {
      expect(regions[i]!.x).toBe(regions[i - 1]!.x + regions[i - 1]!.width + REGION_GAP)
    }
    const more = computeLayout(buildRouteModel({ stops: [...m.stops, stop('X', 'r', 'exploration')], legs: [] }).items)
    expect(more.regions[1]!.width).toBeGreaterThan(regions[1]!.width)
  })

  it('activities sit on a lower row than the main line', () => {
    const { slots } = computeLayout(m.items)
    expect(slots.get(solang.id)!.y).toBeGreaterThan(slots.get(manali.id)!.y)
  })

  it('saved offsets move the drawn position but never the slot, and never change order', () => {
    const base = computeLayout(m.items)
    const dragged = computeLayout(m.items, [{ stop_id: delhi.id, dx: 900, dy: -30 }])
    expect(dragged.slots.get(delhi.id)).toEqual(base.slots.get(delhi.id))
    expect(dragged.positions.get(delhi.id)!.x).toBe(base.slots.get(delhi.id)!.x + 900)
    // Delhi is now drawn far right of Solang, yet the logical order is unchanged
    expect(dragged.positions.get(delhi.id)!.x).toBeGreaterThan(dragged.positions.get(solang.id)!.x)
    expect(buildRouteModel({ stops: all, legs }).stops.map((s) => s.name)).toEqual(m.stops.map((s) => s.name))
  })

  it('Auto Arrange (all offsets zero) restores the slots exactly', () => {
    const dragged = computeLayout(m.items, m.stops.map((s) => ({ stop_id: s.id, dx: 50, dy: 50 })))
    const reset = computeLayout(m.items, [])
    for (const s of m.stops) expect(reset.positions.get(s.id)).toEqual(reset.slots.get(s.id))
    expect(dragged.positions.get(origin.id)).not.toEqual(reset.positions.get(origin.id))
  })

  it('converts a dropped position back to a rounded offset', () => {
    expect(offsetFor({ x: 100, y: 100 }, { x: 150.4, y: 79.6 })).toEqual({ dx: 50, dy: -20 })
  })

  it('computes bounds for jump-to-section', () => {
    expect(boundsOf([])).toBeNull()
    expect(boundsOf([{ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 5, width: 10, height: 10 }])).toEqual({
      x: 0,
      y: 0,
      width: 30,
      height: 15,
    })
  })

  it('stays fast and well-ordered for a 60-stop route', () => {
    const many = Array.from({ length: 60 }, (_, i) =>
      stop(`n${i}`, `k${String(i).padStart(3, '0')}`, i < 20 ? 'departure' : i < 45 ? 'exploration' : 'return'),
    )
    const t0 = performance.now()
    const { positions } = computeLayout(buildRouteModel({ stops: many, legs: [] }).items)
    expect(performance.now() - t0).toBeLessThan(50)
    expect(positions.size).toBe(60)
  })
})
