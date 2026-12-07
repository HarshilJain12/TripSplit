/**
 * Pure model of the LOGICAL itinerary: an ordered list of physical stops joined
 * by legs, grouped into three sections. No React, no Supabase, no DOM, and no
 * knowledge of where anything is drawn — visual position never feeds into
 * anything in this file (see layout.ts for the visual side).
 *
 * The database is the authority (structural RPCs validate everything). The
 * "can I?" helpers here only mirror its rules so the UI can disable controls and
 * explain why; they never replace the server-side checks.
 */

export type RouteSection = 'departure' | 'exploration' | 'return'
export type StopType = 'location_group' | 'transit' | 'accommodation' | 'activity'
export type StopStatus = 'planned' | 'done' | 'skipped'
export type TransportMode = 'unspecified' | 'car' | 'bus' | 'train' | 'flight' | 'bike' | 'walk' | 'metro'
export type StopAnchor = 'origin' | 'destination' | 'return'

export const SECTION_ORDER: readonly RouteSection[] = ['departure', 'exploration', 'return']

export type Stop = {
  id: string
  trip_id: string
  name: string
  node_type: StopType
  subtype: string | null
  section: RouteSection
  anchor: StopAnchor | null
  order_key: string
  arrival_at: string | null
  departure_at: string | null
  notes: string | null
  status: StopStatus
  version: number
}

export type Leg = {
  id: string
  trip_id: string
  from_stop_id: string
  to_stop_id: string
  mode: TransportMode
  departure_at: string | null
  arrival_at: string | null
  notes: string | null
  version: number
}

export type LayoutOffset = {
  stop_id: string
  dx: number
  dy: number
}

export type RouteSnapshot = {
  initialized: boolean
  revision: number
  stops: Stop[]
  legs: Leg[]
  layout: LayoutOffset[]
}

/**
 * Order keys are compared by UTF-16 code unit — the same as Postgres' "C"
 * collation for our ASCII alphabet. NEVER use localeCompare: it would sort
 * 'a' before 'B' and silently reorder the route.
 */
export function compareOrderKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function sortStops<T extends { order_key: string; id: string }>(stops: readonly T[]): T[] {
  return [...stops].sort((a, b) => compareOrderKeys(a.order_key, b.order_key) || compareOrderKeys(a.id, b.id))
}

export interface SectionGroup {
  section: RouteSection
  stops: Stop[]
}

export interface RouteModel {
  /** Live stops in itinerary order. */
  stops: Stop[]
  stopById: Map<string, Stop>
  /** The leg leaving a stop (undefined for the final stop). */
  legAfter: Map<string, Leg>
  /** The leg arriving at a stop (undefined for the first stop). */
  legBefore: Map<string, Leg>
  sections: SectionGroup[]
  /** Chain problems (missing/duplicate legs); empty for a healthy route. */
  problems: string[]
}

export function buildRouteModel(snapshot: Pick<RouteSnapshot, 'stops' | 'legs'>): RouteModel {
  const stops = sortStops(snapshot.stops)
  const stopById = new Map(stops.map((s) => [s.id, s]))
  const legAfter = new Map<string, Leg>()
  const legBefore = new Map<string, Leg>()
  const problems: string[] = []

  for (const leg of snapshot.legs) {
    if (!stopById.has(leg.from_stop_id) || !stopById.has(leg.to_stop_id)) {
      problems.push(`leg ${leg.id} points at a missing stop`)
      continue
    }
    if (legAfter.has(leg.from_stop_id) || legBefore.has(leg.to_stop_id)) {
      problems.push(`duplicate leg at ${leg.from_stop_id}`)
      continue
    }
    legAfter.set(leg.from_stop_id, leg)
    legBefore.set(leg.to_stop_id, leg)
  }
  for (let i = 0; i < stops.length - 1; i++) {
    const leg = legAfter.get(stops[i]!.id)
    if (!leg || leg.to_stop_id !== stops[i + 1]!.id) problems.push(`no leg between stop ${i + 1} and ${i + 2}`)
  }

  const sections: SectionGroup[] = SECTION_ORDER.map((section) => ({
    section,
    stops: stops.filter((s) => s.section === section),
  }))
  return { stops, stopById, legAfter, legBefore, sections, problems }
}

export function neighbours(model: RouteModel, stopId: string): { prev: Stop | undefined; next: Stop | undefined } {
  const i = model.stops.findIndex((s) => s.id === stopId)
  return { prev: i > 0 ? model.stops[i - 1] : undefined, next: i >= 0 ? model.stops[i + 1] : undefined }
}

const sectionRank = (s: RouteSection) => SECTION_ORDER.indexOf(s)

export function legHasInfo(leg: Pick<Leg, 'mode' | 'notes' | 'departure_at' | 'arrival_at'>): boolean {
  return leg.mode !== 'unspecified' || !!leg.notes?.trim() || !!leg.departure_at || !!leg.arrival_at
}

export function isAnchor(stop: Pick<Stop, 'anchor'>): boolean {
  return stop.anchor !== null
}

export type Blocked = { ok: false; reason: string }
export type MoveCheck = { ok: true; section: RouteSection } | Blocked

/** Mirrors the server's move_stop rules (swap with a neighbour). */
export function checkMove(model: RouteModel, stopId: string, direction: 'earlier' | 'later'): MoveCheck {
  const stop = model.stopById.get(stopId)
  if (!stop) return { ok: false, reason: 'This stop no longer exists.' }
  if (stop.anchor) return { ok: false, reason: 'The start, main destination and return point stay where they are.' }
  const { prev, next } = neighbours(model, stopId)
  const other = direction === 'earlier' ? prev : next
  if (!other || other.anchor === 'origin' || other.anchor === 'return') {
    return {
      ok: false,
      reason: direction === 'earlier' ? 'It can’t go before the starting point.' : 'It can’t go after the return point.',
    }
  }
  return { ok: true, section: other.section }
}

/** Sections a stop may be switched to without reordering (server: set_stop_section). */
export function allowedSections(model: RouteModel, stopId: string): RouteSection[] {
  const stop = model.stopById.get(stopId)
  if (!stop || stop.anchor) return []
  const { prev, next } = neighbours(model, stopId)
  const lo = prev ? sectionRank(prev.section) : 0
  const hi = next ? sectionRank(next.section) : SECTION_ORDER.length - 1
  return SECTION_ORDER.filter((s) => sectionRank(s) >= lo && sectionRank(s) <= hi)
}

/** Sections a new stop may take when inserted after `afterStopId` (A -> X -> B). */
export function insertSectionOptions(model: RouteModel, afterStopId: string): RouteSection[] {
  const { next } = neighbours(model, afterStopId)
  const after = model.stopById.get(afterStopId)
  if (!after || !next) return []
  return SECTION_ORDER.filter((s) => sectionRank(s) >= sectionRank(after.section) && sectionRank(s) <= sectionRank(next.section))
}

export function canDeleteStop(stop: Pick<Stop, 'anchor'>): Blocked | { ok: true } {
  return stop.anchor ? { ok: false, reason: 'The start, main destination and return point can’t be deleted.' } : { ok: true }
}

/** Stops in the order a traveller meets them, each with the leg that follows. */
export function itinerary(model: RouteModel): { stop: Stop; legAfter: Leg | undefined; index: number }[] {
  return model.stops.map((stop, index) => ({ stop, legAfter: model.legAfter.get(stop.id), index }))
}
