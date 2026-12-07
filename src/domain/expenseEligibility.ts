/**
 * Who may share an expense (PROJECT_PLAN §13, PROGRESS decisions 2026-12-08).
 * Mirrors the database rule in migration 0008 (`expense_member_allowed`), so
 * the form can say in advance what the server will accept.
 *
 *  - regular expense:            the member's [from, until) window contains
 *                                the expense moment (occurred_at);
 *  - fixed / advance, with a     the window contains the SERVICE moment (e.g.
 *    service date:               the hotel check-in), not the payment date;
 *  - fixed / advance, without:   the window overlaps the trip's planned dates
 *                                at all (a whole-trip package); nobody is
 *                                pre-selected — beneficiaries are chosen.
 *
 * Anyone else needs an ADMIN override (stored on the expense). The suggestion
 * also intersects the linked stop / journey's participant list. Whatever the
 * user finally submits is stored as allocation rows; nothing is recomputed.
 */
import { dayBounds, inWindow, type ParticipantMode, type ParticipationWindow } from './eligibility'

export type Classification = 'regular' | 'fixed_advance'

export type EligibilityReason = 'eligible' | 'not_joined' | 'left' | 'outside_trip'

export type MemberEligibility = {
  memberId: string
  /** May be included without an admin override. */
  allowed: boolean
  reason: EligibilityReason
  /** In the linked stop / journey's participant list (always true without one). */
  inContext: boolean
  suggested: boolean
}

export type ExpenseEligibility = {
  /** What the rule was measured against. */
  basis: 'occurred_at' | 'service_at' | 'trip_dates'
  rows: MemberEligibility[]
  suggested: string[]
}

/** [start, end) of the trip's planned dates in its timezone, as ms. */
export function tripRange(startDate: string, endDate: string, tz: string): { start: number; end: number } {
  return { start: dayBounds(startDate, tz).start, end: dayBounds(endDate, tz).end }
}

function overlaps(w: ParticipationWindow, range: { start: number; end: number }): boolean {
  return Date.parse(w.from) < range.end && (w.until === null || Date.parse(w.until) > range.start)
}

function reasonAt(w: ParticipationWindow, iso: string): EligibilityReason {
  if (inWindow(w, iso)) return 'eligible'
  return Date.parse(iso) < Date.parse(w.from) ? 'not_joined' : 'left'
}

export function expenseEligibility(input: {
  /** Every member (left ones too), in display order (joined_at, id). */
  members: readonly ParticipationWindow[]
  classification: Classification
  occurredAt: string
  serviceAt: string | null
  trip: { startDate: string; endDate: string; tz: string }
  context?: { mode: ParticipantMode; ids: readonly string[] } | null
}): ExpenseEligibility {
  const ctx = input.context?.mode === 'selected' ? new Set(input.context.ids) : null
  const basis: ExpenseEligibility['basis'] =
    input.classification === 'regular' ? 'occurred_at' : input.serviceAt ? 'service_at' : 'trip_dates'
  const range = basis === 'trip_dates' ? tripRange(input.trip.startDate, input.trip.endDate, input.trip.tz) : null
  const at = basis === 'service_at' ? input.serviceAt! : input.occurredAt

  const rows = input.members.map((m): MemberEligibility => {
    const reason: EligibilityReason = range ? (overlaps(m, range) ? 'eligible' : 'outside_trip') : reasonAt(m, at)
    const allowed = reason === 'eligible'
    const inContext = ctx ? ctx.has(m.id) : true
    // A whole-trip advance has no moment to measure: people are chosen, not suggested.
    const suggested = allowed && inContext && basis !== 'trip_dates'
    return { memberId: m.id, allowed, reason, inContext, suggested }
  })
  return { basis, rows, suggested: rows.filter((r) => r.suggested).map((r) => r.memberId) }
}

/** Selected people the rule does not allow: these need an admin override (or removing). */
export function needingOverride(selected: readonly string[], e: ExpenseEligibility): string[] {
  const allowed = new Set(e.rows.filter((r) => r.allowed).map((r) => r.memberId))
  return selected.filter((id) => !allowed.has(id))
}

export const REASON_TEXT: Record<EligibilityReason, string> = {
  eligible: 'Travelling then',
  not_joined: 'Not joined yet',
  left: 'Already left',
  outside_trip: 'Not travelling on this trip',
}
