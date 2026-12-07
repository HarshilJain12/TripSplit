import { BedDouble, Bus, ReceiptText, ShoppingBag, Ticket, UtensilsCrossed, type LucideIcon } from 'lucide-react'
import type { ParticipantMode } from '@/domain/eligibility'
import { legReference, stopReference } from '@/domain/eligibility'
import type { RouteModel } from '@/domain/route'
import type { TimePoint } from '@/domain/timing'
import { fromDateTimeInputs, toDateTimeInputs } from '@/domain/timing'
import type { Expense } from '@/services/expenses'
import type { ExpenseCategory } from '@/types/database'

export const CATEGORIES: { value: ExpenseCategory; label: string; Icon: LucideIcon }[] = [
  { value: 'stay', label: 'Stay', Icon: BedDouble },
  { value: 'food', label: 'Food', Icon: UtensilsCrossed },
  { value: 'transport', label: 'Transport', Icon: Bus },
  { value: 'activities', label: 'Activities', Icon: Ticket },
  { value: 'shopping', label: 'Shopping', Icon: ShoppingBag },
  { value: 'other', label: 'Other', Icon: ReceiptText },
]

export const categoryMeta = (c: ExpenseCategory) => CATEGORIES.find((x) => x.value === c) ?? CATEGORIES[CATEGORIES.length - 1]!


export type ContextRef = { kind: 'stop' | 'leg'; id: string }

/** "Hawa Mahal" / "Jaipur → Pushkar" for a LIVE stop / journey, else null. */
export function liveContextName(model: RouteModel | null, ref: ContextRef): string | null {
  if (!model) return null
  if (ref.kind === 'stop') return model.stopById.get(ref.id)?.name ?? null
  const leg = model.legById.get(ref.id)
  if (!leg) return null
  const from = model.stopById.get(leg.from_stop_id)?.name ?? '?'
  const to = model.stopById.get(leg.to_stop_id)?.name ?? '?'
  return `${from} → ${to}`
}

const ANCHOR_NOTE = { origin: 'start', destination: 'main destination', return: 'return' } as const

/**
 * Stops and journeys in ROUTE order for pickers. Stop names that repeat (a
 * round trip starts and ends in "Delhi") get their role so they can be told apart.
 */
export function contextOptions(model: RouteModel | null): { stops: { id: string; label: string }[]; legs: { id: string; label: string }[] } {
  if (!model) return { stops: [], legs: [] }
  const count = new Map<string, number>()
  for (const s of model.stops) count.set(s.name, (count.get(s.name) ?? 0) + 1)
  const stops = model.stops.map((s) => ({
    id: s.id,
    label: (count.get(s.name) ?? 0) > 1 && s.anchor ? `${s.name} (${ANCHOR_NOTE[s.anchor]})` : s.name,
  }))
  const legs = model.stops.flatMap((s) => {
    const leg = model.legAfter.get(s.id)
    return leg ? [{ id: leg.id, label: liveContextName(model, { kind: 'leg', id: leg.id }) ?? 'Journey' }] : []
  })
  return { stops, legs }
}

export type ContextDisplay ={ kind: 'general' | 'stop' | 'leg'; text: string; removed: boolean }

/** Where an expense belongs, for lists: live name, else the saved label marked as removed. */
export function contextDisplay(e: Pick<Expense, 'stop_id' | 'leg_id' | 'context_label'>, model: RouteModel | null): ContextDisplay {
  const ref: ContextRef | null = e.stop_id ? { kind: 'stop', id: e.stop_id } : e.leg_id ? { kind: 'leg', id: e.leg_id } : null
  if (!ref) return { kind: 'general', text: 'General', removed: false }
  const live = liveContextName(model, ref)
  if (live) return { kind: ref.kind, text: live, removed: false }
  // Stops and journeys are soft-deleted: the expense keeps its association and label.
  const what = ref.kind === 'stop' ? 'stop' : 'journey'
  return { kind: ref.kind, text: e.context_label ? `${e.context_label} (removed ${what})` : `Removed ${what}`, removed: true }
}

/** The participant list of a live stop / journey, for the suggestion. */
export function contextParticipants(model: RouteModel | null, ref: ContextRef | null): { mode: ParticipantMode; ids: string[] } | null {
  if (!model || !ref) return null
  const item = ref.kind === 'stop' ? model.stopById.get(ref.id) : model.legById.get(ref.id)
  return item ? { mode: item.participant_mode, ids: item.participant_ids } : null
}

/** When the stop / journey happens (stop arrival, journey departure …), or null. */
export function contextMoment(model: RouteModel | null, ref: ContextRef | null): TimePoint | null {
  if (!model || !ref) return null
  if (ref.kind === 'stop') {
    const s = model.stopById.get(ref.id)
    return s ? stopReference(s) : null
  }
  const l = model.legById.get(ref.id)
  return l ? legReference(l) : null
}

export function defaultCategory(model: RouteModel | null, ref: ContextRef | null): ExpenseCategory {
  if (!ref) return 'food'
  if (ref.kind === 'leg') return 'transport'
  const s = model?.stopById.get(ref.id)
  if (s?.node_type === 'accommodation') return 'stay'
  if (s?.subtype === 'food' || s?.subtype === 'tea') return 'food'
  if (s?.subtype === 'shopping') return 'shopping'
  if (s?.node_type === 'activity') return 'activities'
  if (s?.node_type === 'transit') return 'transport'
  return 'other'
}

export type DT = { date: string; time: string }

/**
 * Default "when" for a new expense: the stop / journey's own time when it has
 * an exact one; a date-only stop suggests midday of that day; otherwise now.
 */
export function defaultMoment(point: TimePoint | null, tz: string): DT {
  if (point && !point.tbd) return toDateTimeInputs(point, tz)
  if (point) return { date: toDateTimeInputs(point, tz).date, time: '12:00' }
  return toDateTimeInputs({ iso: new Date().toISOString(), tbd: false }, tz)
}

export function dtToIso(dt: DT, tz: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dt.date) || !/^\d{2}:\d{2}$/.test(dt.time)) return null
  return fromDateTimeInputs(dt.date, dt.time, tz).iso
}
