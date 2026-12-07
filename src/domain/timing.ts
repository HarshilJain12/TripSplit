/**
 * Phase 5 — planned timing, pure. No React, no Supabase, no DOM.
 *
 * TIMEZONE STRATEGY: every date and time is interpreted in the TRIP's IANA
 * timezone (trips.timezone, fixed when the trip is created). The browser's own
 * timezone never decides which calendar day something falls on.
 *
 * PRECISION: a time can be exact, or "date only" (`tbd` = time to be decided).
 * A date-only value is stored as local midnight of that date in the trip zone,
 * and that midnight is NEVER shown. Comparisons involving a date-only value
 * only compare calendar days.
 *
 * Everything here is DERIVED from the stored instants: day numbers, day
 * partitions, durations, nights, overnight flags and warnings are never stored.
 * Canvas position never feeds into any of it.
 */
import type { Leg, RouteModel, Stop } from './route'
import { dayKeyInZone, fromZonedInput, toZonedInput } from './zonedTime'

export type TimePoint = { iso: string; tbd: boolean }

export const stopArrival = (s: Pick<Stop, 'arrival_at' | 'arrival_time_tbd'>): TimePoint | null =>
  s.arrival_at ? { iso: s.arrival_at, tbd: s.arrival_time_tbd } : null
export const stopDeparture = (s: Pick<Stop, 'departure_at' | 'departure_time_tbd'>): TimePoint | null =>
  s.departure_at ? { iso: s.departure_at, tbd: s.departure_time_tbd } : null
export const legDeparture = (l: Pick<Leg, 'departure_at' | 'departure_time_tbd'>): TimePoint | null =>
  l.departure_at ? { iso: l.departure_at, tbd: l.departure_time_tbd } : null
export const legArrival = (l: Pick<Leg, 'arrival_at' | 'arrival_time_tbd'>): TimePoint | null =>
  l.arrival_at ? { iso: l.arrival_at, tbd: l.arrival_time_tbd } : null

/** When a stop starts: its arrival, else its departure. */
export const stopStart = (s: Stop): TimePoint | null => stopArrival(s) ?? stopDeparture(s)
/** When a stop ends: its departure, else its arrival. */
export const stopEnd = (s: Stop): TimePoint | null => stopDeparture(s) ?? stopArrival(s)

export const dayOf = (p: TimePoint, tz: string): string => dayKeyInZone(p.iso, tz)

/**
 * -1 / 0 / 1. Two exact times compare as instants; if either is date-only, only
 * the calendar days (trip zone) are compared — so "16 Dec, time TBD" is never
 * "before" 16 Dec 11:00.
 */
export function compareTimes(a: TimePoint, b: TimePoint, tz: string): number {
  if (!a.tbd && !b.tbd) return Math.sign(Date.parse(a.iso) - Date.parse(b.iso))
  const da = dayOf(a, tz)
  const db = dayOf(b, tz)
  return da < db ? -1 : da > db ? 1 : 0
}

/** Whole calendar days from day key `a` to day key `b` ('YYYY-MM-DD'). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
}

/** Day 1 is the trip's start date. Days before it are 0 or negative (and warned about). */
export function dayNumber(dayKey: string, tripStart: string): number {
  return daysBetween(tripStart, dayKey) + 1
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function keyParts(dayKey: string) {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number]
  return { y, m, d, weekday: WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]! }
}

/** '2026-12-16' -> '16 Dec'. */
export function formatDayKey(dayKey: string, opts: { weekday?: boolean } = {}): string {
  const p = keyParts(dayKey)
  return `${opts.weekday ? `${p.weekday} ` : ''}${p.d} ${MONTHS[p.m - 1]}`
}

/** Canvas separator text, e.g. "DAY 02 · 16 DEC". Outside the trip dates only the date is shown. */
export function dayMarkerLabel(dayKey: string, tripStart: string, tripEnd: string): string {
  const n = dayNumber(dayKey, tripStart)
  const date = formatDayKey(dayKey).toUpperCase()
  return n >= 1 && dayKey <= tripEnd ? `DAY ${String(n).padStart(2, '0')} · ${date}` : date
}

/** Timeline heading, e.g. "Day 2 · Wed 16 Dec". */
export function dayHeading(dayKey: string, tripStart: string, tripEnd: string): string {
  const n = dayNumber(dayKey, tripStart)
  const date = formatDayKey(dayKey, { weekday: true })
  return n >= 1 && dayKey <= tripEnd ? `Day ${n} · ${date}` : `${date} · outside the trip dates`
}

/** "16 Dec" / "16–17 Dec" / "30 Dec – 2 Jan". */
export function formatDaySpan(startKey: string, endKey: string): string {
  if (startKey === endKey) return formatDayKey(startKey)
  const a = keyParts(startKey)
  const b = keyParts(endKey)
  if (a.y === b.y && a.m === b.m) return `${a.d}–${b.d} ${MONTHS[a.m - 1]}`
  return `${formatDayKey(startKey)} – ${formatDayKey(endKey)}`
}

/** "11 AM", "3:30 PM" in the trip zone. */
export function formatClock(iso: string, tz: string): string {
  const [h, m] = toZonedInput(iso, tz).slice(11).split(':').map(Number) as [number, number]
  const suffix = h < 12 ? 'AM' : 'PM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return m === 0 ? `${h12} ${suffix}` : `${h12}:${String(m).padStart(2, '0')} ${suffix}`
}

/** "08:00 AM", "03:30 PM" — the Timeline's aligned time column. */
export function formatClockPadded(iso: string, tz: string): string {
  const [h, m] = toZonedInput(iso, tz).slice(11).split(':').map(Number) as [number, number]
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

/** "16 Dec · 11 AM" or "16 Dec · Time TBD". */
export function formatPoint(p: TimePoint, tz: string): string {
  return `${formatDayKey(dayOf(p, tz))} · ${p.tbd ? 'Time TBD' : formatClock(p.iso, tz)}`
}

// ------------------------------------------------------------ form values ----

/** Split a stored value into the panel's separate date and time inputs ('' = empty / unknown time). */
export function toDateTimeInputs(p: TimePoint | null, tz: string): { date: string; time: string } {
  if (!p) return { date: '', time: '' }
  const local = toZonedInput(p.iso, tz)
  return { date: local.slice(0, 10), time: p.tbd ? '' : local.slice(11, 16) }
}

/**
 * Inverse of toDateTimeInputs. No date -> null (cleared). A date without a time
 * is date-only: stored as local midnight with tbd = true.
 */
export function fromDateTimeInputs(date: string, time: string, tz: string): { iso: string | null; tbd: boolean } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { iso: null, tbd: false }
  if (/^\d{2}:\d{2}$/.test(time)) return { iso: fromZonedInput(`${date}T${time}`, tz), tbd: false }
  return { iso: fromZonedInput(`${date}T00:00`, tz), tbd: true }
}

// --------------------------------------------------------------- durations ----

/** "45m", "4h", "1h 30m", "1d 2h". */
export function formatDuration(ms: number): string {
  const totalMin = Math.round(ms / 60_000)
  const d = Math.floor(totalMin / 1440)
  const h = Math.floor((totalMin % 1440) / 60)
  const m = totalMin % 60
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`
  return `${m}m`
}

/** Nights between two points, by calendar date in the trip zone (time of day never matters). */
export function nightsBetween(from: TimePoint, to: TimePoint, tz: string): number {
  return Math.max(0, daysBetween(dayOf(from, tz), dayOf(to, tz)))
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * How long a stop lasts, or null when it can't be known. Stays (accommodation)
 * are counted in nights by calendar date; anything else in hours when both times
 * are exact, or in days when only dates are known.
 */
export function stayDuration(stop: Stop, tz: string): string | null {
  const a = stopArrival(stop)
  const d = stopDeparture(stop)
  if (!a || !d || compareTimes(a, d, tz) > 0) return null
  const nights = nightsBetween(a, d, tz)
  if (stop.node_type === 'accommodation' && nights > 0) return plural(nights, 'night')
  if (!a.tbd && !d.tbd) {
    const ms = Date.parse(d.iso) - Date.parse(a.iso)
    return ms > 0 ? `${formatDuration(ms)} stay` : null
  }
  return nights > 0 ? `${plural(nights + 1, 'day')}` : null
}

export interface JourneyTiming {
  /** "13h" — only when both ends are exact. */
  duration: string | null
  /** Crosses at least one midnight (trip zone). */
  overnight: boolean
  /** Calendar days between departure and arrival (0 = same day). */
  daysLater: number
}

/** An overnight or multi-day journey stays ONE leg: this only describes it. */
export function journeyTiming(leg: Leg, tz: string): JourneyTiming {
  const dep = legDeparture(leg)
  const arr = legArrival(leg)
  if (!dep || !arr || compareTimes(dep, arr, tz) > 0) return { duration: null, overnight: false, daysLater: 0 }
  const daysLater = nightsBetween(dep, arr, tz)
  const duration = !dep.tbd && !arr.tbd ? formatDuration(Date.parse(arr.iso) - Date.parse(dep.iso)) : null
  return { duration, overnight: daysLater > 0, daysLater }
}

// ------------------------------------------------------------ card labels ----

/**
 * Compact timing for a stop card:
 *   "16 Dec · 11 AM–3 PM"  "16 Dec · Time TBD"  "16 Dec · Arrival 11 AM"
 *   "16 Dec · Departs 10 PM"  "16 Dec 8 AM – 18 Dec"  "Unscheduled"
 */
export function stopTimingLabel(stop: Stop, tz: string): string {
  const a = stopArrival(stop)
  const d = stopDeparture(stop)
  if (!a && !d) return 'Unscheduled'
  if (a && d) {
    const da = dayOf(a, tz)
    const dd = dayOf(d, tz)
    if (da === dd) {
      if (!a.tbd && !d.tbd) return `${formatDayKey(da)} · ${formatClock(a.iso, tz)}–${formatClock(d.iso, tz)}`
      if (!a.tbd) return `${formatDayKey(da)} · Arrival ${formatClock(a.iso, tz)}`
      if (!d.tbd) return `${formatDayKey(da)} · Departs ${formatClock(d.iso, tz)}`
      return `${formatDayKey(da)} · Time TBD`
    }
    const end = (p: TimePoint, key: string) => (p.tbd ? formatDayKey(key) : `${formatDayKey(key)} ${formatClock(p.iso, tz)}`)
    return `${end(a, da)} – ${end(d, dd)}`
  }
  if (a) return a.tbd ? `${formatDayKey(dayOf(a, tz))} · Time TBD` : `${formatDayKey(dayOf(a, tz))} · Arrival ${formatClock(a.iso, tz)}`
  return d!.tbd ? `${formatDayKey(dayOf(d!, tz))} · Time TBD` : `${formatDayKey(dayOf(d!, tz))} · Departs ${formatClock(d!.iso, tz)}`
}

/** Short leg badge text: "Dep 10 PM · 13h", "16 Dec → 17 Dec". Null when no times. */
export function legTimingLabel(leg: Leg, tz: string): string | null {
  const dep = legDeparture(leg)
  const arr = legArrival(leg)
  if (!dep && !arr) return null
  const t = journeyTiming(leg, tz)
  const depText = dep ? (dep.tbd ? formatDayKey(dayOf(dep, tz)) : formatClock(dep.iso, tz)) : '?'
  const arrText = arr ? (arr.tbd ? formatDayKey(dayOf(arr, tz)) : formatClock(arr.iso, tz)) : '?'
  return `${depText} → ${arrText}${t.daysLater > 0 ? ` (+${t.daysLater})` : ''}${t.duration ? ` · ${t.duration}` : ''}`
}

export const STATUS_LABEL = {
  planned: 'Planned',
  in_progress: 'In progress',
  done: 'Completed',
  skipped: 'Skipped',
} as const

// ------------------------------------------------------- day partitions ----

/** The calendar day a stop belongs to on the canvas / timeline: its arrival day, else its departure day. */
export function stopDay(stop: Stop, tz: string): string | null {
  const p = stopStart(stop)
  return p ? dayOf(p, tz) : null
}

export interface DayBreak {
  stopId: string
  dayKey: string
  /** "DAY 02 · 16 DEC" */
  label: string
}

/**
 * Where a new calendar day starts along the itinerary. Walks stops in ORDER
 * (never by position): a break is placed before the first stop of each later
 * day. Undated stops stay where they are and never start a day; a stop dated
 * EARLIER than the running day does not create a break (it gets a warning).
 */
export function dayBreaks(stops: readonly Stop[], tz: string, tripStart: string, tripEnd: string): DayBreak[] {
  const out: DayBreak[] = []
  let running: string | null = null
  for (const s of stops) {
    const day = stopDay(s, tz)
    if (!day) continue
    if (running === null || day > running) {
      out.push({ stopId: s.id, dayKey: day, label: dayMarkerLabel(day, tripStart, tripEnd) })
      running = day
    }
  }
  return out
}

/** Earliest and latest calendar day among a group's stops (null when none are dated). */
export function daySpanOf(stops: readonly Stop[], tz: string): { start: string; end: string } | null {
  const keys = stops.flatMap((s) => [stopArrival(s), stopDeparture(s)]).filter((p): p is TimePoint => !!p).map((p) => dayOf(p, tz))
  if (keys.length === 0) return null
  keys.sort()
  return { start: keys[0]!, end: keys[keys.length - 1]! }
}

/** "16–17 Dec · Day 2–3" (null when no stop is dated). */
export function groupDateSummary(stops: readonly Stop[], tz: string, tripStart: string): string | null {
  const span = daySpanOf(stops, tz)
  if (!span) return null
  const a = dayNumber(span.start, tripStart)
  const b = dayNumber(span.end, tripStart)
  const days = a >= 1 ? (a === b ? ` · Day ${a}` : ` · Day ${a}–${b}`) : ''
  return `${formatDaySpan(span.start, span.end)}${days}`
}

// ---------------------------------------------------------------- warnings ----

export type WarningCode =
  | 'before_previous'
  | 'overlaps_previous'
  | 'outside_trip'
  | 'leg_before_stop_departure'
  | 'leg_after_next_arrival'
  | 'leg_stop_mismatch'

export interface TimingWarning {
  code: WarningCode
  message: string
}

/**
 * Schedule problems that are WARNINGS, never blocks (the database only rejects
 * a reversed interval inside one stop or one leg). Keyed by stop id / leg id.
 */
/** A stay (hotel) can contain outings: activities after check-in may start before check-out. */
const STAY = (s: Stop) => s.node_type === 'accommodation'

export function timingWarnings(
  model: Pick<RouteModel, 'stops' | 'legAfter' | 'legBefore' | 'stopById'>,
  tz: string,
  tripStart: string,
  tripEnd: string,
): { stops: Map<string, TimingWarning[]>; legs: Map<string, TimingWarning[]> } {
  const stops = new Map<string, TimingWarning[]>()
  const legs = new Map<string, TimingWarning[]>()
  const add = (m: Map<string, TimingWarning[]>, id: string, w: TimingWarning) => m.set(id, [...(m.get(id) ?? []), w])

  let lastDated: Stop | null = null
  model.stops.forEach((s, i) => {
    const start = stopStart(s)
    const day = start ? dayOf(start, tz) : null
    if (day && (day < tripStart || day > tripEnd)) {
      add(stops, s.id, { code: 'outside_trip', message: `${formatDayKey(day)} is outside the trip dates.` })
    }
    const prev = i > 0 ? model.stops[i - 1]! : null
    if (start && lastDated) {
      const prevStart = stopStart(lastDated)!
      const prevEnd = stopEnd(lastDated)!
      if (compareTimes(start, prevStart, tz) < 0) {
        add(stops, s.id, { code: 'before_previous', message: `Scheduled before ${lastDated.name}, which comes earlier in the route.` })
      } else if (prev && lastDated.id === prev.id && !STAY(prev) && compareTimes(start, prevEnd, tz) < 0) {
        add(stops, s.id, { code: 'overlaps_previous', message: `Starts before ${prev.name} ends.` })
      }
    }
    if (start) lastDated = s

    const leg = model.legAfter.get(s.id)
    if (!leg) return
    const next = model.stopById.get(leg.to_stop_id)
    const dep = legDeparture(leg)
    const arr = legArrival(leg)
    const fromEnd = stopEnd(s)
    const toStart = next ? stopStart(next) : null
    if (dep && fromEnd && !STAY(s) && compareTimes(dep, fromEnd, tz) < 0) {
      add(legs, leg.id, { code: 'leg_before_stop_departure', message: `Leaves before ${s.name} is scheduled to end.` })
    }
    if (arr && toStart && next && compareTimes(arr, toStart, tz) > 0) {
      add(legs, leg.id, { code: 'leg_after_next_arrival', message: `Arrives after ${next.name} is scheduled to start.` })
    }
  })
  return { stops, legs }
}

// -------------------------------------------------------------- sync offers ----

export type SyncAction =
  | { kind: 'leg_departure_from_stop'; label: string; value: TimePoint }
  | { kind: 'leg_arrival_from_stop'; label: string; value: TimePoint }
  | { kind: 'stop_departure_from_leg'; stopId: string; label: string; value: TimePoint }
  | { kind: 'stop_arrival_from_leg'; stopId: string; label: string; value: TimePoint }

const samePoint = (a: TimePoint, b: TimePoint) => a.tbd === b.tbd && Date.parse(a.iso) === Date.parse(b.iso)

/**
 * Explicit, user-triggered ways to line a journey up with the stops it connects.
 * Nothing is ever applied automatically: missing leg times are OFFERED from the
 * stops, and when both sides are set but disagree, both directions are offered.
 */
export function legSyncActions(leg: Leg, from: Stop | undefined, to: Stop | undefined, tz: string): SyncAction[] {
  const out: SyncAction[] = []
  const dep = legDeparture(leg)
  const arr = legArrival(leg)
  const fromDep = from ? stopDeparture(from) : null
  const toArr = to ? stopArrival(to) : null
  if (from && fromDep && (!dep || !samePoint(dep, fromDep))) {
    out.push({ kind: 'leg_departure_from_stop', label: `Use ${from.name}’s departure (${formatPoint(fromDep, tz)})`, value: fromDep })
  }
  if (to && toArr && (!arr || !samePoint(arr, toArr))) {
    out.push({ kind: 'leg_arrival_from_stop', label: `Use ${to.name}’s arrival (${formatPoint(toArr, tz)})`, value: toArr })
  }
  if (from && dep && (!fromDep || !samePoint(dep, fromDep))) {
    out.push({ kind: 'stop_departure_from_leg', stopId: from.id, label: `Set ${from.name}’s departure to ${formatPoint(dep, tz)}`, value: dep })
  }
  if (to && arr && (!toArr || !samePoint(arr, toArr))) {
    out.push({ kind: 'stop_arrival_from_leg', stopId: to.id, label: `Set ${to.name}’s arrival to ${formatPoint(arr, tz)}`, value: arr })
  }
  return out
}

/** True when the stops on either side and the leg disagree (shown as a gentle note, not an error). */
export function legDisagreesWithStops(leg: Leg, from: Stop | undefined, to: Stop | undefined): boolean {
  const dep = legDeparture(leg)
  const arr = legArrival(leg)
  const fromDep = from ? stopDeparture(from) : null
  const toArr = to ? stopArrival(to) : null
  return (!!dep && !!fromDep && !samePoint(dep, fromDep)) || (!!arr && !!toArr && !samePoint(arr, toArr))
}

