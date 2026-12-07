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
/** 'done' is shown as Completed. Never changed automatically. */
export type StopStatus = 'planned' | 'in_progress' | 'done' | 'skipped'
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
  /** Phase 5: the value is a calendar date in the trip timezone (stored as local midnight); the time is not known yet. */
  arrival_time_tbd: boolean
  departure_time_tbd: boolean
  /** The user's "these timings are tentative" marker. */
  schedule_tentative: boolean
  /** Phase 6: 'all' = everyone eligible at its time (derived); 'selected' = exactly participant_ids. */
  participant_mode: 'all' | 'selected'
  /** trip_members ids; empty unless participant_mode is 'selected'. */
  participant_ids: string[]
  notes: string | null
  status: StopStatus
  version: number
  /** Location group (organisational label on a contiguous run). Structural: changed via RPCs only. */
  group_id: string | null
  /** Phase 7 (0008): ESTIMATED cost in minor units. Planning data only — never read by money code. Absent before 0008. */
  est_cost_minor?: number | null
}

/**
 * A location group (Delhi, Manali …): a label on a CONTIGUOUS run of physical
 * stops in one chapter. It is not a stop: it has no order key, no legs and no
 * money of its own. Its date range, size and chapter are derived from its stops.
 */
export type LocationGroup = {
  id: string
  trip_id: string
  name: string
  notes: string | null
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
  departure_time_tbd: boolean
  arrival_time_tbd: boolean
  participant_mode: 'all' | 'selected'
  participant_ids: string[]
  notes: string | null
  version: number
  /** Phase 7 (0008): ESTIMATED cost in minor units. Planning data only — never read by money code. */
  est_cost_minor?: number | null
}

export type LayoutOffset = {
  stop_id: string
  dx: number
  dy: number
}

export type GroupOffset = {
  group_id: string
  dx: number
  dy: number
}

export type RouteSnapshot = {
  initialized: boolean
  revision: number
  stops: Stop[]
  legs: Leg[]
  layout: LayoutOffset[]
  groups: LocationGroup[]
  group_layout: GroupOffset[]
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

/** One item of the collapsed-level route: a standalone stop, or a whole group. */
export type RouteItem =
  | { kind: 'stop'; stop: Stop; section: RouteSection }
  | { kind: 'group'; group: LocationGroup; stops: Stop[]; section: RouteSection }

export interface SectionGroup {
  section: RouteSection
  stops: Stop[]
  items: RouteItem[]
}

export interface RouteModel {
  /** Live stops in itinerary order. */
  stops: Stop[]
  stopById: Map<string, Stop>
  /** The leg leaving a stop (undefined for the final stop). */
  legAfter: Map<string, Leg>
  /** The leg arriving at a stop (undefined for the first stop). */
  legBefore: Map<string, Leg>
  legById: Map<string, Leg>
  /** Live groups that contain at least one stop. */
  groupById: Map<string, LocationGroup>
  /** Each group's stops, in itinerary order. */
  groupStops: Map<string, Stop[]>
  /** The route at "collapsed" level: stops and groups in order. */
  items: RouteItem[]
  sections: SectionGroup[]
  /** Chain problems (missing/duplicate legs, split groups); empty for a healthy route. */
  problems: string[]
}

export function buildRouteModel(
  snapshot: Pick<RouteSnapshot, 'stops' | 'legs'> & Partial<Pick<RouteSnapshot, 'groups'>>,
): RouteModel {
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

  const legById = new Map(snapshot.legs.map((l) => [l.id, l]))

  // Groups: only those that actually hold stops (an empty group never renders).
  const groupsIn = new Map((snapshot.groups ?? []).map((g) => [g.id, g]))
  const groupStops = new Map<string, Stop[]>()
  for (const s of stops) {
    if (!s.group_id) continue
    if (!groupsIn.has(s.group_id)) {
      problems.push(`stop ${s.id} is in an unknown group`)
      continue
    }
    const list = groupStops.get(s.group_id) ?? []
    list.push(s)
    groupStops.set(s.group_id, list)
  }
  const groupById = new Map([...groupStops.keys()].map((id) => [id, groupsIn.get(id)!]))

  // Collapsed-level items. A group that appears in two runs is reported (the DB forbids it).
  const items: RouteItem[] = []
  const seen = new Set<string>()
  for (const s of stops) {
    const g = s.group_id ? groupById.get(s.group_id) : undefined
    if (!g) {
      items.push({ kind: 'stop', stop: s, section: s.section })
      continue
    }
    const last = items[items.length - 1]
    if (last?.kind === 'group' && last.group.id === g.id) continue
    if (seen.has(g.id)) problems.push(`group ${g.id} is not contiguous`)
    seen.add(g.id)
    items.push({ kind: 'group', group: g, stops: groupStops.get(g.id)!, section: s.section })
  }

  const sections: SectionGroup[] = SECTION_ORDER.map((section) => ({
    section,
    stops: stops.filter((s) => s.section === section),
    items: items.filter((i) => i.section === section),
  }))
  return { stops, stopById, legAfter, legBefore, legById, groupById, groupStops, items, sections, problems }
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

/** The stops of the item next to a block (a single stop, or a whole group unless reordering inside it). */
function neighbourItem(model: RouteModel, edge: Stop, direction: 'earlier' | 'later', within: string | null): Stop[] | null {
  const { prev, next } = neighbours(model, edge.id)
  const n = direction === 'earlier' ? prev : next
  if (!n) return null
  if (within) return n.group_id === within ? [n] : null
  if (n.group_id) return model.groupStops.get(n.group_id) ?? [n]
  return [n]
}

const pinned = (stops: Stop[]) => stops.some((s) => s.anchor === 'origin' || s.anchor === 'return')

/**
 * Mirrors the server's move_stop rules. An ungrouped stop swaps with the next
 * item (a stop or a whole group); a grouped stop only reorders inside its group.
 */
export function checkMove(model: RouteModel, stopId: string, direction: 'earlier' | 'later'): MoveCheck {
  const stop = model.stopById.get(stopId)
  if (!stop) return { ok: false, reason: 'This stop no longer exists.' }
  if (stop.anchor) return { ok: false, reason: 'The start, main destination and return point stay where they are.' }
  const other = neighbourItem(model, stop, direction, stop.group_id)
  if (!other && stop.group_id) {
    const g = model.groupById.get(stop.group_id)
    return {
      ok: false,
      reason: `It is the ${direction === 'earlier' ? 'first' : 'last'} stop in ${g?.name ?? 'its group'}. Remove it from the group first, or move the whole group.`,
    }
  }
  if (!other || pinned(other)) {
    return {
      ok: false,
      reason: direction === 'earlier' ? 'It can’t go before the starting point.' : 'It can’t go after the return point.',
    }
  }
  return { ok: true, section: other[0]!.section }
}

/** Mirrors the server's move_group rules: the whole group swaps with the next item. */
export function checkGroupMove(model: RouteModel, groupId: string, direction: 'earlier' | 'later'): MoveCheck {
  const stops = model.groupStops.get(groupId)
  if (!stops?.length) return { ok: false, reason: 'This group no longer exists.' }
  if (pinned(stops)) return { ok: false, reason: 'A group holding the start or return point stays in place.' }
  const edge = direction === 'earlier' ? stops[0]! : stops[stops.length - 1]!
  const other = neighbourItem(model, edge, direction, null)
  if (!other || pinned(other)) {
    return {
      ok: false,
      reason: direction === 'earlier' ? 'It can’t go before the starting point.' : 'It can’t go after the return point.',
    }
  }
  return { ok: true, section: other[0]!.section }
}

/** Sections a stop may be switched to without reordering (server: set_stop_section). Grouped stops follow their group. */
export function allowedSections(model: RouteModel, stopId: string): RouteSection[] {
  const stop = model.stopById.get(stopId)
  if (!stop || stop.anchor || stop.group_id) return []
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

/** Chapters a whole group may switch to without reordering (server: set_group_section). */
export function groupSectionOptions(model: RouteModel, groupId: string): RouteSection[] {
  const stops = model.groupStops.get(groupId)
  if (!stops?.length || stops.some((s) => s.anchor)) return []
  const prev = neighbours(model, stops[0]!.id).prev
  const next = neighbours(model, stops[stops.length - 1]!.id).next
  const lo = prev ? sectionRank(prev.section) : 0
  const hi = next ? sectionRank(next.section) : SECTION_ORDER.length - 1
  return SECTION_ORDER.filter((s) => sectionRank(s) >= lo && sectionRank(s) <= hi)
}

/**
 * Group choices for a stop inserted after `afterStopId` (mirrors insert_stop):
 * between two stops of one group it is `forced` into that group; next to a group
 * it may optionally join it; groups never nest.
 */
export function insertGroupChoice(
  model: RouteModel,
  afterStopId: string,
): { forced: LocationGroup | null; optional: LocationGroup[] } {
  const after = model.stopById.get(afterStopId)
  const { next } = neighbours(model, afterStopId)
  if (!after || !next) return { forced: null, optional: [] }
  if (after.group_id && after.group_id === next.group_id) {
    return { forced: model.groupById.get(after.group_id) ?? null, optional: [] }
  }
  const optional = [after.group_id, next.group_id]
    .filter((id): id is string => !!id)
    .map((id) => model.groupById.get(id))
    .filter((g): g is LocationGroup => !!g)
  return { forced: null, optional }
}

/** Ungrouped stops right next to a group, in the same chapter, that could join it. */
export function joinableNeighbours(model: RouteModel, groupId: string): { before?: Stop; after?: Stop } {
  const stops = model.groupStops.get(groupId)
  if (!stops?.length) return {}
  const prev = neighbours(model, stops[0]!.id).prev
  const next = neighbours(model, stops[stops.length - 1]!.id).next
  // The fixed start/return points are not offered (the database would allow it; the UI keeps them standalone).
  const ok = (s: Stop | undefined) => !!s && !s.group_id && !s.anchor && s.section === stops[0]!.section
  return { before: ok(prev) ? prev : undefined, after: ok(next) ? next : undefined }
}

/** Groups an ungrouped stop could join (it sits right before or after them, same chapter). */
export function joinableGroups(model: RouteModel, stopId: string): LocationGroup[] {
  const stop = model.stopById.get(stopId)
  if (!stop || stop.group_id || stop.anchor === 'origin' || stop.anchor === 'return') return []
  const { prev, next } = neighbours(model, stopId)
  return [prev, next]
    .filter((s): s is Stop => !!s && !!s.group_id && s.section === stop.section)
    .map((s) => model.groupById.get(s.group_id!))
    .filter((g, i, a): g is LocationGroup => !!g && a.findIndex((x) => x?.id === g.id) === i)
}

/** Only the first or last stop of a group can leave it (otherwise the group would split). */
export function canLeaveGroup(model: RouteModel, stopId: string): Blocked | { ok: true } {
  const stop = model.stopById.get(stopId)
  if (!stop?.group_id) return { ok: false, reason: 'This stop is not in a group.' }
  const stops = model.groupStops.get(stop.group_id) ?? []
  if (stops[0]?.id === stopId || stops[stops.length - 1]?.id === stopId) return { ok: true }
  return { ok: false, reason: 'Only the first or last stop can leave a group. Move it to an end of the group first.' }
}

/** Earliest and latest planned time among a group's stops (derived, never stored). */
export function groupTimeRange(stops: readonly Stop[]): { start: string; end: string } | null {
  const times = stops.flatMap((s) => [s.arrival_at, s.departure_at]).filter((t): t is string => !!t)
  if (times.length === 0) return null
  const sorted = [...times].sort((a, b) => Date.parse(a) - Date.parse(b))
  return { start: sorted[0]!, end: sorted[sorted.length - 1]! }
}

/** Stops in the order a traveller meets them, each with the leg that follows. */
export function itinerary(model: RouteModel): { stop: Stop; legAfter: Leg | undefined; index: number }[] {
  return model.stops.map((stop, index) => ({ stop, legAfter: model.legAfter.get(stop.id), index }))
}
