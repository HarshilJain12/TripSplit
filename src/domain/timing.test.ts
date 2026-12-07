import { describe, expect, it } from 'vitest'
import { computeLayout, DAY_GAP, NODE_W } from './layout'
import { buildRouteModel, type Leg, type Stop, type StopType } from './route'
import {
  compareTimes,
  dayBreaks,
  dayHeading,
  dayMarkerLabel,
  dayNumber,
  formatClock,
  formatClockPadded,
  formatDuration,
  fromDateTimeInputs,
  groupDateSummary,
  journeyTiming,
  legSyncActions,
  legTimingLabel,
  stayDuration,
  stopTimingLabel,
  timingWarnings,
  toDateTimeInputs,
} from './timing'

const TZ = 'Asia/Kolkata'
const START = '2026-12-15'
const END = '2026-12-20'

/** Local wall-clock time in the trip zone -> stored instant. */
const at = (local: string) => fromDateTimeInputs(local.slice(0, 10), local.slice(11, 16), TZ).iso!
const dateOnly = (day: string) => fromDateTimeInputs(day, '', TZ).iso!

let seq = 0
function stop(name: string, extra: Partial<Stop> = {}, type: StopType = 'activity'): Stop {
  seq += 1
  return {
    id: `s-${name}`,
    trip_id: 't',
    name,
    node_type: type,
    subtype: null,
    section: 'exploration',
    anchor: null,
    order_key: `a${String(seq).padStart(4, '0')}`,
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
    id: `l-${from.name}-${to.name}`,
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
const chain = (stops: Stop[], extra: Record<string, Partial<Leg>> = {}) =>
  stops.slice(1).map((to, i) => leg(stops[i]!, to, extra[`${stops[i]!.name}>${to.name}`] ?? {}))

describe('date and time inputs (trip timezone)', () => {
  it('a date without a time is date-only, stored as local midnight in the trip zone', () => {
    expect(fromDateTimeInputs('2026-12-16', '', TZ)).toEqual({ iso: '2026-12-15T18:30:00.000Z', tbd: true })
    expect(fromDateTimeInputs('2026-12-16', '11:00', TZ)).toEqual({ iso: '2026-12-16T05:30:00.000Z', tbd: false })
    expect(fromDateTimeInputs('', '11:00', TZ)).toEqual({ iso: null, tbd: false })
  })

  it('round-trips and never shows the stored midnight of a date-only value', () => {
    expect(toDateTimeInputs({ iso: dateOnly('2026-12-16'), tbd: true }, TZ)).toEqual({ date: '2026-12-16', time: '' })
    expect(toDateTimeInputs({ iso: at('2026-12-16T00:00'), tbd: false }, TZ)).toEqual({ date: '2026-12-16', time: '00:00' })
  })

  it('the calendar day comes from the trip zone, not from UTC or the browser', () => {
    // 16 Dec 02:00 IST is still 15 Dec in UTC.
    const s = stop('Early', { arrival_at: at('2026-12-16T02:00') })
    expect(stopTimingLabel(s, TZ)).toBe('16 Dec · Arrival 2 AM')
    expect(dayBreaks([s], TZ, START, END)[0]!.dayKey).toBe('2026-12-16')
  })

  it('formats 12-hour clock times', () => {
    expect(formatClock(at('2026-12-16T11:00'), TZ)).toBe('11 AM')
    expect(formatClock(at('2026-12-16T15:30'), TZ)).toBe('3:30 PM')
    expect(formatClock(at('2026-12-16T00:05'), TZ)).toBe('12:05 AM')
    expect(formatClock(at('2026-12-16T12:00'), TZ)).toBe('12 PM')
    expect(formatClockPadded(at('2026-12-15T08:00'), TZ)).toBe('08:00 AM')
    expect(formatClockPadded(at('2026-12-16T15:30'), TZ)).toBe('03:30 PM')
  })
})

describe('comparing times with missing precision', () => {
  it('compares exact times as instants and date-only values by calendar day', () => {
    const t11 = { iso: at('2026-12-16T11:00'), tbd: false }
    const t15 = { iso: at('2026-12-16T15:00'), tbd: false }
    const d16 = { iso: dateOnly('2026-12-16'), tbd: true }
    const d17 = { iso: dateOnly('2026-12-17'), tbd: true }
    expect(compareTimes(t11, t15, TZ)).toBe(-1)
    expect(compareTimes(t15, d16, TZ)).toBe(0)
    expect(compareTimes(d16, t11, TZ)).toBe(0)
    expect(compareTimes(d17, t15, TZ)).toBe(1)
  })
})

describe('durations, nights and overnight journeys', () => {
  it('stay duration in hours for exact times', () => {
    const s = stop('Sarojini Market', { arrival_at: at('2026-12-16T11:00'), departure_at: at('2026-12-16T15:00') })
    expect(stayDuration(s, TZ)).toBe('4h stay')
    expect(stopTimingLabel(s, TZ)).toBe('16 Dec · 11 AM–3 PM')
  })

  it('accommodation counts nights by calendar date, whatever the times', () => {
    const hotel = stop('Hotel', { arrival_at: at('2026-12-17T23:30'), departure_at: dateOnly('2026-12-19'), departure_time_tbd: true }, 'accommodation')
    expect(stayDuration(hotel, TZ)).toBe('2 nights')
    const dayUse = stop('Day hotel', { arrival_at: at('2026-12-16T08:00'), departure_at: at('2026-12-16T18:00') }, 'accommodation')
    expect(stayDuration(dayUse, TZ)).toBe('10h stay')
  })

  it('unknown or impossible durations are null, never guessed', () => {
    expect(stayDuration(stop('A', { arrival_at: at('2026-12-16T11:00') }), TZ)).toBeNull()
    expect(stayDuration(stop('B', { arrival_at: dateOnly('2026-12-16'), arrival_time_tbd: true, departure_at: at('2026-12-16T15:00') }), TZ)).toBeNull()
    expect(stayDuration(stop('C', { arrival_at: dateOnly('2026-12-16'), arrival_time_tbd: true, departure_at: dateOnly('2026-12-18'), departure_time_tbd: true }), TZ)).toBe('3 days')
  })

  it('an overnight journey is one leg with a duration and a +1 day marker', () => {
    const a = stop('Delhi')
    const b = stop('Manali')
    const l = leg(a, b, { departure_at: at('2026-12-16T22:00'), arrival_at: at('2026-12-17T11:00') })
    expect(journeyTiming(l, TZ)).toEqual({ duration: '13h', overnight: true, daysLater: 1 })
    expect(legTimingLabel(l, TZ)).toBe('10 PM → 11 AM (+1) · 13h')
  })

  it('a same-day or date-only journey has no invented duration', () => {
    const a = stop('A')
    const b = stop('B')
    expect(journeyTiming(leg(a, b, { departure_at: at('2026-12-16T07:00'), arrival_at: at('2026-12-16T08:00') }), TZ)).toEqual({
      duration: '1h',
      overnight: false,
      daysLater: 0,
    })
    const l = leg(a, b, { departure_at: dateOnly('2026-12-16'), departure_time_tbd: true, arrival_at: dateOnly('2026-12-18'), arrival_time_tbd: true })
    expect(journeyTiming(l, TZ)).toEqual({ duration: null, overnight: true, daysLater: 2 })
    expect(journeyTiming(leg(a, b, { departure_at: at('2026-12-16T07:00') }), TZ).duration).toBeNull()
  })

  it('formats durations', () => {
    expect(formatDuration(45 * 60_000)).toBe('45m')
    expect(formatDuration(90 * 60_000)).toBe('1h 30m')
    expect(formatDuration(26 * 3_600_000)).toBe('1d 2h')
    expect(formatDuration(48 * 3_600_000)).toBe('2d')
  })
})

describe('card labels', () => {
  it('covers every precision combination', () => {
    expect(stopTimingLabel(stop('U'), TZ)).toBe('Unscheduled')
    expect(stopTimingLabel(stop('T', { arrival_at: dateOnly('2026-12-16'), arrival_time_tbd: true }), TZ)).toBe('16 Dec · Time TBD')
    expect(stopTimingLabel(stop('A', { arrival_at: at('2026-12-16T11:00') }), TZ)).toBe('16 Dec · Arrival 11 AM')
    expect(stopTimingLabel(stop('D', { departure_at: at('2026-12-16T22:00') }), TZ)).toBe('16 Dec · Departs 10 PM')
    expect(
      stopTimingLabel(stop('M', { arrival_at: at('2026-12-16T08:00'), departure_at: dateOnly('2026-12-18'), departure_time_tbd: true }), TZ),
    ).toBe('16 Dec 8 AM – 18 Dec')
    expect(
      stopTimingLabel(stop('X', { arrival_at: at('2026-12-16T08:00'), departure_at: dateOnly('2026-12-16'), departure_time_tbd: true }), TZ),
    ).toBe('16 Dec · Arrival 8 AM')
  })
})

describe('day numbering and day partitions', () => {
  it('numbers days from the trip start date', () => {
    expect(dayNumber('2026-12-15', START)).toBe(1)
    expect(dayNumber('2026-12-16', START)).toBe(2)
    expect(dayMarkerLabel('2026-12-16', START, END)).toBe('DAY 02 · 16 DEC')
    expect(dayMarkerLabel('2026-12-14', START, END)).toBe('14 DEC')
    expect(dayHeading('2026-12-16', START, END)).toBe('Day 2 · Wed 16 Dec')
    expect(dayHeading('2026-12-21', START, END)).toBe('Mon 21 Dec · outside the trip dates')
  })

  it('places a break before the first stop of each new day; undated stops stay in place', () => {
    const stops = [
      stop('IIT Patna', { departure_at: at('2026-12-15T08:00') }),
      stop('Undated'),
      stop('NDLS', { arrival_at: at('2026-12-16T07:00') }),
      stop('Hotel', { arrival_at: at('2026-12-16T08:00') }),
      stop('Manali', { arrival_at: at('2026-12-17T11:00') }),
      stop('Oops earlier', { arrival_at: at('2026-12-16T09:00') }),
      stop('Sissu', { arrival_at: dateOnly('2026-12-19'), arrival_time_tbd: true }),
    ]
    expect(dayBreaks(stops, TZ, START, END).map((b) => [b.stopId, b.label])).toEqual([
      ['s-IIT Patna', 'DAY 01 · 15 DEC'],
      ['s-NDLS', 'DAY 02 · 16 DEC'],
      ['s-Manali', 'DAY 03 · 17 DEC'],
      ['s-Sissu', 'DAY 05 · 19 DEC'],
    ])
  })

  it('a route with no dates has no breaks', () => {
    expect(dayBreaks([stop('a'), stop('b')], TZ, START, END)).toEqual([])
  })

  it('summarises a group date range with day numbers (derived, nothing when undated)', () => {
    const delhi = [
      stop('NDLS', { arrival_at: at('2026-12-16T07:00') }),
      stop('Cab', { departure_at: at('2026-12-17T01:00') }),
    ]
    expect(groupDateSummary(delhi, TZ, START)).toBe('16–17 Dec · Day 2–3')
    expect(groupDateSummary([delhi[0]!], TZ, START)).toBe('16 Dec · Day 2')
    expect(groupDateSummary([stop('x')], TZ, START)).toBeNull()
  })
})

describe('warnings (never blocks)', () => {
  it('flags out-of-order, overlapping and out-of-trip stops', () => {
    const a = stop('A', { arrival_at: at('2026-12-16T11:00'), departure_at: at('2026-12-16T15:00') })
    const b = stop('B', { arrival_at: at('2026-12-16T14:00') }) // overlaps A
    const c = stop('C', { arrival_at: at('2026-12-16T09:00') }) // before B
    const d = stop('D', { arrival_at: at('2026-12-25T09:00') }) // after the trip
    const stops = [a, b, c, d]
    const w = timingWarnings(buildRouteModel({ stops, legs: chain(stops) }), TZ, START, END)
    expect(w.stops.get('s-B')?.map((x) => x.code)).toEqual(['overlaps_previous'])
    expect(w.stops.get('s-C')?.map((x) => x.code)).toEqual(['before_previous'])
    expect(w.stops.get('s-D')?.map((x) => x.code)).toEqual(['outside_trip'])
    expect(w.stops.has('s-A')).toBe(false)
  })

  it('date-only values on the same day are not conflicts', () => {
    const a = stop('A', { arrival_at: at('2026-12-16T15:00') })
    const b = stop('B', { arrival_at: dateOnly('2026-12-16'), arrival_time_tbd: true })
    const w = timingWarnings(buildRouteModel({ stops: [a, b], legs: chain([a, b]) }), TZ, START, END)
    expect(w.stops.size).toBe(0)
  })

  it('flags a journey leaving before its stop ends or arriving after the next stop starts', () => {
    const a = stop('Hotel', { departure_at: at('2026-12-16T18:00') })
    const b = stop('Manali', { arrival_at: at('2026-12-17T11:00') })
    const legs = chain([a, b], { 'Hotel>Manali': { departure_at: at('2026-12-16T17:00'), arrival_at: at('2026-12-17T12:00') } })
    const w = timingWarnings(buildRouteModel({ stops: [a, b], legs }), TZ, START, END)
    expect(w.legs.get(legs[0]!.id)?.map((x) => x.code)).toEqual(['leg_before_stop_departure', 'leg_after_next_arrival'])
  })

  it('a clean schedule has no warnings', () => {
    const stops = [
      stop('IIT Patna', { departure_at: at('2026-12-15T08:00') }),
      stop('NDLS', { arrival_at: at('2026-12-16T07:00') }),
      stop('Hotel', { arrival_at: at('2026-12-16T08:00'), departure_at: at('2026-12-16T18:00') }, 'accommodation'),
      stop('Manali', { arrival_at: at('2026-12-17T11:00') }),
    ]
    const legs = chain(stops, { 'Hotel>Manali': { departure_at: at('2026-12-16T22:00'), arrival_at: at('2026-12-17T11:00') } })
    const w = timingWarnings(buildRouteModel({ stops, legs }), TZ, START, END)
    expect([...w.stops.keys(), ...w.legs.keys()]).toEqual([])
  })
})

describe('explicit leg/stop sync offers', () => {
  it('offers stop times for an empty leg (prefill) without applying anything', () => {
    const a = stop('Hotel', { departure_at: at('2026-12-16T22:00') })
    const b = stop('Manali', { arrival_at: at('2026-12-17T11:00') })
    const l = leg(a, b)
    expect(legSyncActions(l, a, b, TZ).map((x) => x.kind)).toEqual(['leg_departure_from_stop', 'leg_arrival_from_stop'])
    expect(l.departure_at).toBeNull()
  })

  it('offers both directions when the leg and stops disagree, nothing when they match', () => {
    const a = stop('Hotel', { departure_at: at('2026-12-16T18:00') })
    const b = stop('Manali', { arrival_at: at('2026-12-17T11:00') })
    const l = leg(a, b, { departure_at: at('2026-12-16T22:00'), arrival_at: at('2026-12-17T11:00') })
    expect(legSyncActions(l, a, b, TZ).map((x) => x.kind)).toEqual(['leg_departure_from_stop', 'stop_departure_from_leg'])
    const same = leg(a, b, { departure_at: at('2026-12-16T18:00'), arrival_at: at('2026-12-17T11:00') })
    expect(legSyncActions(same, a, b, TZ)).toEqual([])
  })
})

describe('day separators on the canvas layout', () => {
  it('opens a gap before each new day, inside groups too, and ignores dragged offsets', () => {
    const stops = [
      stop('Patna', { departure_at: at('2026-12-15T08:00') }),
      stop('NDLS', { arrival_at: at('2026-12-16T07:00'), group_id: 'g' }),
      stop('Hotel', { arrival_at: at('2026-12-16T08:00'), group_id: 'g' }),
      stop('Cab', { arrival_at: at('2026-12-17T01:00'), group_id: 'g' }),
      stop('Manali', { arrival_at: at('2026-12-17T11:00') }),
    ]
    const model = buildRouteModel({ stops, legs: chain(stops), groups: [{ id: 'g', trip_id: 't', name: 'Delhi', notes: null, version: 1 }] })
    const breaks = new Set(dayBreaks(model.stops, TZ, START, END).map((b) => b.stopId))
    expect([...breaks]).toEqual(['s-Patna', 's-NDLS', 's-Cab'])

    const plain = computeLayout(model.items)
    const dated = computeLayout(model.items, [], [], new Set(), breaks)
    // Patna moves right by one gap; the group by two (before Patna, before the group).
    expect(dated.slots.get('s-Patna')!.x - plain.slots.get('s-Patna')!.x).toBe(DAY_GAP)
    expect(dated.groups.get('g')!.slot.x - plain.groups.get('g')!.slot.x).toBe(2 * DAY_GAP)
    expect(dated.groups.get('g')!.width - plain.groups.get('g')!.width).toBe(DAY_GAP) // inner break
    expect(dated.dayMarkers.map((m) => [m.stopId, m.groupId])).toEqual([
      ['s-Patna', null],
      ['s-NDLS', null],
      ['s-Cab', 'g'],
    ])
    // A separator sits between the previous card and the next one.
    const cab = dated.dayMarkers[2]!
    expect(cab.x).toBeGreaterThan(dated.slots.get('s-Hotel')!.x + NODE_W)
    expect(cab.x).toBeLessThan(dated.slots.get('s-Cab')!.x)

    // Dragging (saved offsets) moves cards, never separators or days.
    const dragged = computeLayout(model.items, [{ stop_id: 's-Manali', dx: -900, dy: 40 }], [], new Set(), breaks)
    expect(dragged.dayMarkers).toEqual(dated.dayMarkers)

    // A collapsed group hides its inner separator (its card shows the day range instead).
    const collapsed = computeLayout(model.items, [], [], new Set(['g']), breaks)
    expect(collapsed.dayMarkers.map((m) => m.stopId)).toEqual(['s-Patna', 's-NDLS'])
  })
})

describe('stays contain outings', () => {
  it('activities during a multi-night hotel stay are not overlap warnings', () => {
    const hotel = stop('Hotel', { arrival_at: at('2026-12-17T12:00'), departure_at: dateOnly('2026-12-19'), departure_time_tbd: true }, 'accommodation')
    const solang = stop('Solang', { arrival_at: dateOnly('2026-12-18'), arrival_time_tbd: true })
    const stops = [hotel, solang]
    const legs = chain(stops, { 'Hotel>Solang': { departure_at: at('2026-12-18T09:00') } })
    const w = timingWarnings(buildRouteModel({ stops, legs }), TZ, START, END)
    expect([...w.stops.keys(), ...w.legs.keys()]).toEqual([])
    // …but an activity before check-in still is.
    const early = stop('Early', { arrival_at: at('2026-12-17T08:00') })
    const w2 = timingWarnings(buildRouteModel({ stops: [hotel, early], legs: chain([hotel, early]) }), TZ, START, END)
    expect(w2.stops.get('s-Early')?.map((x) => x.code)).toEqual(['before_previous'])
  })
})
