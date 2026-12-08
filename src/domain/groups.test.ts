import { describe, expect, it } from 'vitest'
import {
  allowedSections,
  buildRouteModel,
  canLeaveGroup,
  checkGroupMove,
  checkMove,
  groupSectionOptions,
  groupTimeRange,
  insertGroupChoice,
  joinableGroups,
  joinableNeighbours,
  type Leg,
  type LocationGroup,
  type RouteSection,
  type Stop,
  type StopType,
} from './route'
import { hiddenLegs, nodeIdForStop, visibleLegs } from './groupView'
import { CARD_W, computeLayout, computeVerticalLayout, expandedGroupSize, expandedGroupSizeVertical, GAP_X, NODE_H, NODE_W, V_ACT_SHIFT, V_GAP, V_PAD_TOP } from './layout'

let seq = 0
function stop(name: string, key: string, section: RouteSection, extra: Partial<Stop> = {}): Stop {
  return {
    id: `s-${name}`,
    trip_id: 't',
    name,
    node_type: 'transit' as StopType,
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
function chain(stops: Stop[]): Leg[] {
  return stops.slice(1).map((to, i) => ({
    id: `l-${++seq}`,
    trip_id: 't',
    from_stop_id: stops[i]!.id,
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
  }))
}
const group = (id: string, name: string): LocationGroup => ({ id, trip_id: 't', name, notes: null, version: 1 })

// IIT Patna → [Delhi: Station, Hotel, Market, Cab] → [Manali: Manali, Mall Road] → IIT Patna
const DELHI = group('g-delhi', 'Delhi')
const MANALI = group('g-manali', 'Manali')
const origin = stop('IIT Patna', 'A', 'departure', { anchor: 'origin', node_type: 'location_group' })
const station = stop('Station', 'B', 'departure', { group_id: DELHI.id })
const hotel = stop('Hotel', 'C', 'departure', { group_id: DELHI.id, node_type: 'accommodation', arrival_at: '2026-12-02T05:00:00Z' })
const market = stop('Market', 'D', 'departure', { group_id: DELHI.id, node_type: 'activity' })
const cab = stop('Cab', 'E', 'departure', { group_id: DELHI.id, departure_at: '2026-12-03T18:30:00Z' })
const manali = stop('Manali', 'k', 'exploration', { anchor: 'destination', node_type: 'location_group', group_id: MANALI.id })
const mall = stop('Mall Road', 'm', 'exploration', { node_type: 'activity', group_id: MANALI.id })
const solo = stop('Solang', 'p', 'exploration', { node_type: 'activity' })
const home = stop('IIT Patna ', 'z', 'return', { anchor: 'return', node_type: 'location_group' })
const stops = [origin, station, hotel, market, cab, manali, mall, solo, home]
const legs = chain(stops)
const model = buildRouteModel({ stops, legs, groups: [DELHI, MANALI] })

describe('route model with groups', () => {
  it('lists the collapsed-level route: stops and whole groups in order', () => {
    expect(model.items.map((i) => (i.kind === 'stop' ? i.stop.name : `[${i.group.name}]`))).toEqual([
      'IIT Patna',
      '[Delhi]',
      '[Manali]',
      'Solang',
      'IIT Patna ',
    ])
    expect(model.groupStops.get(DELHI.id)!.map((s) => s.name)).toEqual(['Station', 'Hotel', 'Market', 'Cab'])
    expect(model.problems).toEqual([])
    // groups are labels: the physical route and its legs are unchanged
    expect(model.stops).toHaveLength(9)
    expect(model.legAfter.size).toBe(8)
  })

  it('reports a split group and ignores groups without stops', () => {
    const split = buildRouteModel({
      stops: [origin, station, { ...hotel, group_id: null }, market, home],
      legs: chain([origin, station, { ...hotel, group_id: null }, market, home]),
      groups: [DELHI, group('g-empty', 'Empty')],
    })
    expect(split.problems.some((p) => p.includes('not contiguous'))).toBe(true)
    expect(split.groupById.has('g-empty')).toBe(false)
  })

  it('derives the planned date range from its stops (never stored)', () => {
    expect(groupTimeRange(model.groupStops.get(DELHI.id)!)).toEqual({ start: '2026-12-02T05:00:00Z', end: '2026-12-03T18:30:00Z' })
    expect(groupTimeRange([station])).toBeNull()
  })
})

describe('collapsed / expanded connection mapping', () => {
  it('expanded: every real leg is drawn between real stops', () => {
    const v = visibleLegs(model, new Set())
    expect(v.map((x) => x.leg.id)).toEqual(legs.map((l) => l.id))
    expect(v.every((x) => x.source === x.from.id && x.target === x.to.id)).toBe(true)
  })

  it('collapsed: external legs attach to the group card, internal legs are hidden (not removed)', () => {
    const collapsed = new Set([DELHI.id])
    const v = visibleLegs(model, collapsed)
    const into = v.find((x) => x.target === DELHI.id)!
    const out = v.find((x) => x.source === DELHI.id)!
    // the SAME leg rows: into Delhi's first stop and out of its last stop
    expect(into.leg.id).toBe(legs[0]!.id)
    expect(into.to.id).toBe(station.id)
    expect(out.leg.id).toBe(legs[4]!.id)
    expect(out.from.id).toBe(cab.id)
    expect(hiddenLegs(model, collapsed).map((l) => l.id)).toEqual([legs[1]!.id, legs[2]!.id, legs[3]!.id])
    // nothing duplicated: visible + hidden = all legs, once each
    expect(v.length + hiddenLegs(model, collapsed).length).toBe(legs.length)
  })

  it('two collapsed neighbours are joined by the one real leg between them', () => {
    const v = visibleLegs(model, new Set([DELHI.id, MANALI.id]))
    const between = v.filter((x) => x.source === DELHI.id && x.target === MANALI.id)
    expect(between).toHaveLength(1)
    expect(between[0]!.leg.from_stop_id).toBe(cab.id)
    expect(between[0]!.leg.to_stop_id).toBe(manali.id)
    expect(nodeIdForStop(market, new Set([DELHI.id]))).toBe(DELHI.id)
    expect(nodeIdForStop(market, new Set())).toBe(market.id)
  })

  it('collapsing never changes the model itself', () => {
    const before = JSON.stringify(model.stops)
    visibleLegs(model, new Set([DELHI.id, MANALI.id]))
    expect(JSON.stringify(model.stops)).toBe(before)
  })
})

describe('group rules (mirror the database)', () => {
  it('grouped stops reorder only inside their group', () => {
    expect(checkMove(model, hotel.id, 'earlier').ok).toBe(true)
    const edge = checkMove(model, station.id, 'earlier')
    expect(edge.ok).toBe(false)
    if (!edge.ok) expect(edge.reason).toMatch(/first stop in Delhi/)
    expect(checkMove(model, cab.id, 'later').ok).toBe(false)
  })

  it('an ungrouped stop jumps a whole group; groups move as one block', () => {
    expect(checkMove(model, solo.id, 'earlier')).toEqual({ ok: true, section: 'exploration' })
    expect(checkGroupMove(model, DELHI.id, 'earlier').ok).toBe(false) // origin is pinned
    expect(checkGroupMove(model, DELHI.id, 'later')).toEqual({ ok: true, section: 'exploration' })
    expect(checkGroupMove(model, MANALI.id, 'later')).toEqual({ ok: true, section: 'exploration' })
  })

  it('insert choices: forced inside a group, optional next to one', () => {
    expect(insertGroupChoice(model, hotel.id)).toEqual({ forced: DELHI, optional: [] })
    expect(insertGroupChoice(model, origin.id)).toEqual({ forced: null, optional: [DELHI] })
    expect(insertGroupChoice(model, cab.id)).toEqual({ forced: null, optional: [DELHI, MANALI] })
    expect(insertGroupChoice(model, solo.id)).toEqual({ forced: null, optional: [] })
  })

  it('only edge stops can leave; joinable neighbours share the chapter', () => {
    expect(canLeaveGroup(model, station.id).ok).toBe(true)
    expect(canLeaveGroup(model, hotel.id).ok).toBe(false)
    expect(joinableNeighbours(model, MANALI.id)).toEqual({ before: undefined, after: solo })
    expect(joinableNeighbours(model, DELHI.id)).toEqual({ before: undefined, after: undefined })
    expect(joinableGroups(model, solo.id)).toEqual([MANALI])
    expect(allowedSections(model, hotel.id)).toEqual([]) // follows its group
  })

  it('chapter options for a group respect the neighbours; anchors keep groups in place', () => {
    expect(groupSectionOptions(model, DELHI.id)).toEqual(['departure', 'exploration'])
    expect(groupSectionOptions(model, MANALI.id)).toEqual([]) // holds the destination
  })
})

describe('layout with groups', () => {
  it('collapsed groups take one card slot; expanded groups grow with their stops', () => {
    const open = computeLayout(model.items)
    const shut = computeLayout(model.items, [], [], new Set([DELHI.id]))
    const delhiOpen = open.groups.get(DELHI.id)!
    expect(delhiOpen.collapsed).toBe(false)
    expect(delhiOpen.width).toBe(expandedGroupSize(model.groupStops.get(DELHI.id)!).width)
    expect(shut.groups.get(DELHI.id)!.width).toBe(CARD_W)
    // items after Delhi shift left by the difference, nothing overlaps
    const dx = delhiOpen.width - CARD_W
    expect(open.groups.get(MANALI.id)!.slot.x - shut.groups.get(MANALI.id)!.slot.x).toBe(dx)
    expect(open.groups.get(MANALI.id)!.slot.x).toBe(delhiOpen.slot.x + delhiOpen.width + GAP_X)
  })

  it('stops inside an expanded group are placed relative to it, in order', () => {
    const l = computeLayout(model.items)
    expect(l.parentOf.get(hotel.id)).toBe(DELHI.id)
    const xs = model.groupStops.get(DELHI.id)!.map((s) => l.slots.get(s.id)!.x)
    for (let i = 1; i < xs.length; i++) expect(xs[i]!).toBeGreaterThan(xs[i - 1]! + NODE_W - 1)
    expect(xs[0]!).toBeLessThan(l.groups.get(DELHI.id)!.width)
    expect(l.parentOf.has(solo.id)).toBe(false)
  })

  it('moving a group moves its contents; collapsing keeps saved offsets for later', () => {
    const offsets = [{ stop_id: hotel.id, dx: 12, dy: 30 }]
    const moved = computeLayout(model.items, offsets, [{ group_id: DELHI.id, dx: 200, dy: 40 }])
    const base = computeLayout(model.items, offsets)
    expect(moved.groups.get(DELHI.id)!.position.x - base.groups.get(DELHI.id)!.position.x).toBe(200)
    // child position is relative, so it is unchanged in the group's frame
    expect(moved.positions.get(hotel.id)).toEqual(base.positions.get(hotel.id))
    const shut = computeLayout(model.items, offsets, [], new Set([DELHI.id]))
    expect(shut.positions.has(hotel.id)).toBe(false) // not drawn …
    const reopened = computeLayout(model.items, offsets, [], new Set())
    expect(reopened.positions.get(hotel.id)).toEqual(base.positions.get(hotel.id)) // … and restored, untouched
  })
})

describe('phone layout (top to bottom)', () => {
  /** Absolute top-left of a stop (grouped stops are stored relative to their group). */
  const abs = (l: ReturnType<typeof computeVerticalLayout>, id: string) => {
    const p = l.positions.get(id)!
    const g = l.parentOf.get(id)
    const box = g ? l.groups.get(g)! : null
    return box ? { x: box.position.x + p.x, y: box.position.y + p.y } : p
  }

  it('follows the itinerary downwards: every stop is below the one before it', () => {
    const l = computeVerticalLayout(model.items)
    const ys = model.stops.map((s) => abs(l, s.id).y)
    for (let i = 1; i < ys.length; i++) expect(ys[i]!).toBeGreaterThanOrEqual(ys[i - 1]! + NODE_H)
  })

  it('stacks the chapters down the page with the same width, no overlap', () => {
    const l = computeVerticalLayout(model.items)
    expect(l.regions.map((r) => r.section)).toEqual(['departure', 'exploration', 'return'])
    for (let i = 1; i < l.regions.length; i++) {
      const prev = l.regions[i - 1]!
      expect(l.regions[i]!.y).toBeGreaterThan(prev.y + prev.height)
      expect(l.regions[i]!.width).toBe(prev.width)
      expect(l.regions[i]!.x).toBe(0)
    }
  })

  it('steps activities to the right of the main column; other stops stay on it', () => {
    const l = computeVerticalLayout(model.items, new Set([DELHI.id, MANALI.id]))
    expect(abs(l, solo.id).x - abs(l, origin.id).x).toBe(V_ACT_SHIFT)
    expect(abs(l, home.id).x).toBe(abs(l, origin.id).x)
  })

  it('collapsed groups take one card; expanded groups grow downwards with their stops', () => {
    const open = computeVerticalLayout(model.items)
    const shut = computeVerticalLayout(model.items, new Set([DELHI.id]))
    const delhi = open.groups.get(DELHI.id)!
    expect(delhi.height).toBe(expandedGroupSizeVertical(model.groupStops.get(DELHI.id)!).height)
    expect(shut.groups.get(DELHI.id)!.width).toBe(CARD_W)
    // what follows Delhi moves up by the difference, and sits one gap below it
    const manaliOpen = open.groups.get(MANALI.id)!.slot.y
    expect(manaliOpen - shut.groups.get(MANALI.id)!.slot.y).toBe(delhi.height - shut.groups.get(DELHI.id)!.height)
    // Manali opens the next chapter: below Delhi, at the top of that chapter's page
    const exploration = open.regions.find((r) => r.section === 'exploration')!
    expect(exploration.y).toBeGreaterThan(delhi.slot.y + delhi.height)
    expect(manaliOpen).toBe(exploration.y + V_PAD_TOP)
    // within a chapter, consecutive items are one gap apart
    expect(open.slots.get(solo.id)!.y).toBe(manaliOpen + open.groups.get(MANALI.id)!.height + V_GAP)
    // grouped stops lie inside their group, in order
    const ys = model.groupStops.get(DELHI.id)!.map((s) => open.slots.get(s.id)!.y)
    for (let i = 1; i < ys.length; i++) expect(ys[i]!).toBeGreaterThan(ys[i - 1]!)
    expect(ys.at(-1)! + NODE_H).toBeLessThanOrEqual(delhi.height)
  })

  it('never uses saved drag offsets (they belong to the left-to-right layout)', () => {
    const l = computeVerticalLayout(model.items)
    for (const [id, p] of l.positions) expect(p).toEqual(l.slots.get(id))
  })

  it('puts day dividers between days, as horizontal lines', () => {
    const l = computeVerticalLayout(model.items, new Set(), new Set([solo.id, market.id]))
    const solang = l.dayMarkers.find((m) => m.stopId === solo.id)!
    expect(solang.groupId).toBeNull()
    expect(solang.y).toBeLessThan(l.slots.get(solo.id)!.y)
    const inDelhi = l.dayMarkers.find((m) => m.stopId === market.id)!
    expect(inDelhi.groupId).toBe(DELHI.id)
    expect(inDelhi.y).toBeLessThan(l.slots.get(market.id)!.y)
    expect(inDelhi.y).toBeGreaterThan(l.slots.get(hotel.id)!.y + NODE_H)
  })

  it('is as wide as a phone screen at a readable zoom', () => {
    const l = computeVerticalLayout(model.items)
    // main column + the activity step + margins: about 1:1 on a 390 px phone
    expect(l.regions[0]!.width).toBeLessThanOrEqual(NODE_W + V_ACT_SHIFT + 60)
  })
})
