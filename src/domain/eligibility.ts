/**
 * Participation eligibility (PROJECT_PLAN §13). Pure and deterministic: no
 * React, no Supabase, no "now" unless passed in.
 *
 * Boundary convention (also documented in migration 0006):
 *
 *     participates_from <= t < participates_until      (until = null → open-ended)
 *
 * so someone who joins at 10:00 is in for an event at 10:00, and someone who
 * leaves at 10:00 is out for an event at 10:00.
 *
 * Three questions are kept apart, because the expense engine (Phase 7) needs
 * them separately:
 *   1. time-based eligibility        — `timeStatus`, from the member's window;
 *   2. contextual participation      — a stop's / journey's own participant list
 *                                      (`itemParticipation`);
 *   3. the actual beneficiaries      — chosen per expense and stored as rows;
 *                                      `suggestParticipants` only *suggests* them.
 * Admin overrides (selecting someone outside their dates) and fixed advance
 * expenses (paid before the service, e.g. a hotel booked weeks ahead) are the
 * caller's decision: nothing here forbids an explicit selection.
 */
import type { Leg, Stop } from './route'
import { legArrival, legDeparture, stopArrival, stopDeparture, type TimePoint } from './timing'
import { dayKeyInZone, fromZonedInput } from './zonedTime'

export type ParticipationWindow = {
  /** trip_members.id */
  id: string
  /** participates_from (ISO instant). */
  from: string
  /** participates_until (ISO instant) or null = still travelling. */
  until: string | null
}

export type ParticipantMode = 'all' | 'selected'

/** Time-based status of one member for one moment. */
export type TimeStatus =
  | 'eligible' // the window contains the moment
  | 'not_joined' // the moment is before they join
  | 'left' // the moment is at/after they leave
  | 'partial_day' // date-only moment: they join or leave during that day
  | 'undated' // the item has no date yet: time can't decide

const ms = (iso: string) => Date.parse(iso)

/** from <= t < until */
export function inWindow(w: ParticipationWindow, iso: string): boolean {
  const t = ms(iso)
  return ms(w.from) <= t && (w.until === null || t < ms(w.until))
}

function nextDayKey(dayKey: string): string {
  const d = new Date(`${dayKey}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** [start, end) of a calendar day in the trip timezone. */
export function dayBounds(dayKey: string, tz: string): { start: number; end: number } {
  return { start: ms(fromZonedInput(`${dayKey}T00:00`, tz)!), end: ms(fromZonedInput(`${nextDayKey(dayKey)}T00:00`, tz)!) }
}

/**
 * Is this member in at this moment? An exact time uses the convention above.
 * A date-only moment ("16 Dec, time TBD") is `eligible` only if the window
 * covers that whole day; if they join or leave during it, it is `partial_day`
 * (never silently charged — a person must decide).
 */
export function timeStatus(w: ParticipationWindow, at: TimePoint | null, tz: string): TimeStatus {
  if (!at) return 'undated'
  const from = ms(w.from)
  const until = w.until === null ? Infinity : ms(w.until)
  if (!at.tbd) {
    const t = ms(at.iso)
    if (t < from) return 'not_joined'
    if (t >= until) return 'left'
    return 'eligible'
  }
  const day = dayBounds(dayKeyInZone(at.iso, tz), tz)
  if (from >= day.end) return 'not_joined'
  if (until <= day.start) return 'left'
  if (from <= day.start && until >= day.end) return 'eligible'
  return 'partial_day'
}

// ------------------------------------------------------- items (stop / leg) ----

/** When a stop / journey "happens" for default eligibility: stop arrival (else departure); journey departure (else arrival). */
export const stopReference = (s: Stop): TimePoint | null => stopArrival(s) ?? stopDeparture(s)
export const legReference = (l: Leg): TimePoint | null => legDeparture(l) ?? legArrival(l)

export type ItemSpan = { start: TimePoint | null; end: TimePoint | null }
export const stopSpan = (s: Stop): ItemSpan => ({ start: stopArrival(s) ?? stopDeparture(s), end: stopDeparture(s) ?? stopArrival(s) })
export const legSpan = (l: Leg): ItemSpan => ({ start: legDeparture(l) ?? legArrival(l), end: legArrival(l) ?? legDeparture(l) })

/** [start, end) in ms, mirroring SQL participation_item_span; null when undated. */
function spanBounds(span: ItemSpan, tz: string): { start: number; end: number } | null {
  if (!span.start || !span.end) return null
  const start = span.start.tbd ? dayBounds(dayKeyInZone(span.start.iso, tz), tz).start : ms(span.start.iso)
  const end = span.end.tbd ? dayBounds(dayKeyInZone(span.end.iso, tz), tz).end : ms(span.end.iso) + 1
  return { start, end }
}

/** Does the member's window touch the item at all? (Mirrors the database guard on who non-admins may add.) */
export function overlapsSpan(w: ParticipationWindow, span: ItemSpan, tz: string): boolean {
  const b = spanBounds(span, tz)
  if (!b) return true
  return ms(w.from) < b.end && (w.until === null || ms(w.until) > b.start)
}

/** True when they join or leave strictly inside the item (e.g. joins in the middle of a hotel stay). */
export function crossesSpan(w: ParticipationWindow, span: ItemSpan, tz: string): boolean {
  const b = spanBounds(span, tz)
  if (!b) return false
  const inside = (t: number) => t > b.start && t < b.end
  return inside(ms(w.from)) || (w.until !== null && inside(ms(w.until)))
}

export type ParticipantRow = {
  memberId: string
  time: TimeStatus
  /** Counted as taking part (default rule for 'all', the explicit list for 'selected'). */
  included: boolean
  /** Explicitly ticked in a 'selected' list. */
  explicit: boolean
  /** Joins or leaves during this item — worth a review, never decided automatically. */
  crosses: boolean
  /** Window doesn't touch the item at all: only an admin may add them. */
  adminOnly: boolean
}

export type ItemParticipation = {
  mode: ParticipantMode
  rows: ParticipantRow[]
  includedIds: string[]
  /** No date yet: the list is a tentative plan; time-based eligibility comes later. */
  undated: boolean
  /** Explicitly selected although outside their travel dates. */
  selectedOutside: string[]
}

/**
 * Who takes part in a stop or journey.
 *  - 'all': everyone whose window contains the item's reference time (undated
 *    → everyone, tentatively; a date-only day they only partly cover → not
 *    included until someone selects them).
 *  - 'selected': exactly the stored list, which never changes by itself.
 * `members` must already be in the stable display order (joined_at, id).
 */
export function itemParticipation(input: {
  mode: ParticipantMode
  selectedIds: readonly string[]
  reference: TimePoint | null
  span: ItemSpan
  members: readonly ParticipationWindow[]
  tz: string
}): ItemParticipation {
  const selected = new Set(input.selectedIds)
  const rows = input.members.map((m): ParticipantRow => {
    const time = timeStatus(m, input.reference, input.tz)
    const explicit = input.mode === 'selected' && selected.has(m.id)
    const byDefault = time === 'eligible' || time === 'undated'
    return {
      memberId: m.id,
      time,
      explicit,
      included: input.mode === 'all' ? byDefault : explicit,
      crosses: crossesSpan(m, input.span, input.tz),
      adminOnly: !overlapsSpan(m, input.span, input.tz),
    }
  })
  return {
    mode: input.mode,
    rows,
    includedIds: rows.filter((r) => r.included).map((r) => r.memberId),
    undated: input.reference === null,
    selectedOutside: rows.filter((r) => r.explicit && (r.time === 'not_joined' || r.time === 'left')).map((r) => r.memberId),
  }
}

export function stopParticipation(stop: Stop, members: readonly ParticipationWindow[], tz: string): ItemParticipation {
  return itemParticipation({
    mode: stop.participant_mode,
    selectedIds: stop.participant_ids,
    reference: stopReference(stop),
    span: stopSpan(stop),
    members,
    tz,
  })
}

export function legParticipation(leg: Leg, members: readonly ParticipationWindow[], tz: string): ItemParticipation {
  return itemParticipation({
    mode: leg.participant_mode,
    selectedIds: leg.participant_ids,
    reference: legReference(leg),
    span: legSpan(leg),
    members,
    tz,
  })
}

/** Location groups have no participants of their own: summarise their stops. */
export function groupParticipationSummary(perStop: readonly ItemParticipation[], total: number): string | null {
  if (perStop.length === 0 || total === 0) return null
  const counts = perStop.map((p) => p.includedIds.length)
  const sets = new Set(perStop.map((p) => [...p.includedIds].sort().join(',')))
  if (sets.size === 1) return counts[0] === total ? `All ${total} members` : `${counts[0]} of ${total} members`
  const lo = Math.min(...counts)
  const hi = Math.max(...counts)
  return lo === hi ? `Mixed · ${lo} of ${total} per stop` : `Mixed · ${lo}–${hi} of ${total} per stop`
}

// ------------------------------------------------ expense-engine interface ----

export type Exclusion = { memberId: string; reason: Exclude<TimeStatus, 'eligible'> | 'not_in_context' }

/**
 * For the Phase 7 expense form: who is eligible at a moment, who isn't and
 * why, and the suggested default beneficiaries. The suggestion is time-eligible
 * members ∩ the linked stop/journey's participants (when it has an explicit
 * list). Date-only / undated moments never auto-include someone who only
 * partly overlaps. The caller stores whatever the user finally selects as
 * allocation rows; nothing here is recomputed later.
 *
 * Advance (prepaid) expenses must pass the SERVICE moment (e.g. the hotel
 * check-in), not the payment date, or explicitly choose beneficiaries.
 */
export function suggestParticipants(input: {
  members: readonly ParticipationWindow[]
  at: TimePoint | null
  tz: string
  context?: { mode: ParticipantMode; ids: readonly string[] } | null
}): { eligible: string[]; excluded: Exclusion[]; suggested: string[] } {
  const eligible: string[] = []
  const excluded: Exclusion[] = []
  const suggested: string[] = []
  const ctx = input.context?.mode === 'selected' ? new Set(input.context.ids) : null
  for (const m of input.members) {
    const t = timeStatus(m, input.at, input.tz)
    if (t !== 'eligible') {
      excluded.push({ memberId: m.id, reason: t })
      continue
    }
    eligible.push(m.id)
    if (ctx && !ctx.has(m.id)) excluded.push({ memberId: m.id, reason: 'not_in_context' })
    else suggested.push(m.id)
  }
  return { eligible, excluded, suggested }
}

// --------------------------------------------------------- members view ----

export type PresenceStatus = 'unscheduled' | 'scheduled' | 'travelling' | 'left'

/**
 * Derived (never stored) status of a member relative to `now`:
 *  - unscheduled: planning trip and the window is still the system default;
 *  - scheduled:   starts in the future (planned, not yet actual);
 *  - travelling:  now is inside the window;
 *  - left:        the window ended (actual departure, or a past end).
 */
export function presenceStatus(w: ParticipationWindow, nowIso: string, opts: { isDefault: boolean; planning: boolean }): PresenceStatus {
  const now = ms(nowIso)
  if (w.until !== null && ms(w.until) <= now) return 'left'
  if (ms(w.from) > now) return opts.isDefault && opts.planning ? 'unscheduled' : 'scheduled'
  return 'travelling'
}

export function presenceSummary(statuses: readonly PresenceStatus[]): { total: number; travelling: number; later: number; left: number } {
  return {
    total: statuses.length,
    travelling: statuses.filter((s) => s === 'travelling').length,
    later: statuses.filter((s) => s === 'scheduled' || s === 'unscheduled').length,
    left: statuses.filter((s) => s === 'left').length,
  }
}
