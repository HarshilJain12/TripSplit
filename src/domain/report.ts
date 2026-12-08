/**
 * Trip report (PROJECT_PLAN §18): category / day breakdowns, estimate scopes
 * and the travel recap. Pure and integer-only. Every money figure here is
 * derived from ACTUAL live expenses; estimates appear only in
 * `estimateScopes`, as separate figures, and never in a total.
 */
import { sumMinor } from './money'
import type { LedgerExpense } from './ledger'
import type { RouteModel, RouteSection, Stop, TransportMode } from './route'
import { daysBetween, dayNumber } from './timing'
import { dayKeyInZone } from './zonedTime'

export const CATEGORY_ORDER = ['stay', 'food', 'transport', 'activities', 'shopping', 'other'] as const
export type Category = (typeof CATEGORY_ORDER)[number]

export type ReportExpense = LedgerExpense & { category: Category; occurred_at: string }

const live = <T extends { deleted_at: string | null }>(xs: readonly T[]) => xs.filter((e) => e.deleted_at === null)

/** part / total in basis points (1 % = 100), floored, exact; null when total is 0. */
export function shareBp(part: number, total: number): number | null {
  if (total <= 0) return null
  return Number((BigInt(part) * 10_000n) / BigInt(total))
}

/** "33.3 %" style text from basis points (one decimal, floored). */
export function formatBp(bp: number | null): string {
  if (bp === null) return '—'
  return `${Math.floor(bp / 100)}.${Math.floor((bp % 100) / 10)}%`
}

export type CategoryRow = { category: Category; total: number; count: number; bp: number | null }

/** Actual spend per category, all six in fixed order (zeros included). Rows sum to `total` exactly. */
export function categoryBreakdown(expenses: readonly ReportExpense[]): { total: number; rows: CategoryRow[] } {
  const xs = live(expenses)
  const total = sumMinor(xs.map((e) => e.amount_minor))
  const rows = CATEGORY_ORDER.map((category) => {
    const mine = xs.filter((e) => e.category === category)
    const t = sumMinor(mine.map((e) => e.amount_minor))
    return { category, total: t, count: mine.length, bp: shareBp(t, total) }
  })
  return { total, rows }
}

export type DayBucket = {
  /** 'before' = paid before Day 1 (advance bookings), 'after' = after the last planned day. */
  kind: 'before' | 'day' | 'after'
  /** The calendar day (trip timezone) for 'day'; null for the before/after buckets. */
  dayKey: string | null
  /** Trip day number (Day 1 = start date) for 'day'. */
  day: number | null
  total: number
  count: number
  /** Running total up to and including this bucket. */
  cumulative: number
}

/**
 * Actual spend by the day it was PAID (`occurred_at`, trip timezone) — never
 * by an advance's "used on" date, so a hotel paid in November sits in
 * "Before the trip". Every planned day appears (zero days included); money
 * outside the planned dates goes to the before/after buckets, never dropped.
 * Buckets sum to the total exactly.
 */
export function dailySpend(
  expenses: readonly ReportExpense[],
  trip: { startDate: string; endDate: string; tz: string },
): { total: number; buckets: DayBucket[] } {
  const xs = live(expenses)
  const byDay = new Map<string, { total: number; count: number }>()
  const before = { total: 0, count: 0 }
  const after = { total: 0, count: 0 }
  for (const e of xs) {
    const key = dayKeyInZone(e.occurred_at, trip.tz)
    const slot = key < trip.startDate ? before : key > trip.endDate ? after : (byDay.get(key) ?? { total: 0, count: 0 })
    slot.total = sumMinor([slot.total, e.amount_minor])
    slot.count += 1
    if (key >= trip.startDate && key <= trip.endDate) byDay.set(key, slot)
  }
  const buckets: DayBucket[] = []
  let running = 0
  const push = (b: Omit<DayBucket, 'cumulative'>) => {
    running = sumMinor([running, b.total])
    buckets.push({ ...b, cumulative: running })
  }
  if (before.count) push({ kind: 'before', dayKey: null, day: null, ...before })
  const days = Math.max(0, daysBetween(trip.startDate, trip.endDate)) + 1
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.parse(`${trip.startDate}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10)
    const v = byDay.get(d) ?? { total: 0, count: 0 }
    push({ kind: 'day', dayKey: d, day: dayNumber(d, trip.startDate), ...v })
  }
  if (after.count) push({ kind: 'after', dayKey: null, day: null, ...after })
  return { total: sumMinor(xs.map((e) => e.amount_minor)), buckets }
}

export type EstimateScope = 'journeys' | 'stays' | 'places'
export type EstimateItem = { scope: EstimateScope; estimate: number | null; actual: number | null }
export type EstimateScopeRow = {
  scope: EstimateScope
  /** Items in this scope that carry an estimate. */
  items: number
  estimated: number
  /** Actual spend recorded ON those same items (not elsewhere in the ledger). */
  linkedActual: number
  /** Estimated items with no expense linked to them — unknown, NOT ₹0. */
  withoutActual: number
}

/** Which scope a stop belongs to for estimate comparison. */
export const stopScope = (s: Pick<Stop, 'node_type'>): EstimateScope => (s.node_type === 'accommodation' ? 'stays' : 'places')

/**
 * Estimates vs the actuals linked to the SAME items, per scope. Only items
 * that have an estimate are compared; items without one are ignored (a
 * general expense, e.g. a package, is never spread over items).
 */
export function estimateScopes(items: readonly EstimateItem[]): EstimateScopeRow[] {
  const scopes: EstimateScope[] = ['journeys', 'stays', 'places']
  return scopes
    .map((scope) => {
      const mine = items.filter((i): i is EstimateItem & { estimate: number } => i.scope === scope && i.estimate !== null)
      return {
        scope,
        items: mine.length,
        estimated: sumMinor(mine.map((i) => i.estimate)),
        linkedActual: sumMinor(mine.map((i) => i.actual ?? 0)),
        withoutActual: mine.filter((i) => i.actual === null).length,
      }
    })
    .filter((r) => r.items > 0)
}

// ------------------------------------------------------------------ recap ----

export type TripRecap = {
  plannedDays: number
  /** From the recorded start to the recorded close (calendar days, trip zone); null if either is missing. */
  actualDays: number | null
  stops: number
  completedStops: number
  skippedStops: number
  activities: number
  completedActivities: number
  groups: number
  /** Modes chosen in the itinerary (planned, not proof of travel), most used first. */
  plannedModes: { mode: Exclude<TransportMode, 'unspecified'>; legs: number }[]
  undecidedLegs: number
}

export function tripRecap(
  model: Pick<RouteModel, 'stops' | 'legById' | 'groupById'>,
  trip: { startDate: string; endDate: string; tz: string; startedAt: string | null; closedAt: string | null },
): TripRecap {
  const legs = [...model.legById.values()]
  const modes = new Map<Exclude<TransportMode, 'unspecified'>, number>()
  for (const l of legs) if (l.mode !== 'unspecified') modes.set(l.mode, (modes.get(l.mode) ?? 0) + 1)
  const activities = model.stops.filter((s) => s.node_type === 'activity')
  return {
    plannedDays: Math.max(0, daysBetween(trip.startDate, trip.endDate)) + 1,
    actualDays:
      trip.startedAt && trip.closedAt ? Math.max(0, daysBetween(dayKeyInZone(trip.startedAt, trip.tz), dayKeyInZone(trip.closedAt, trip.tz))) + 1 : null,
    stops: model.stops.length,
    completedStops: model.stops.filter((s) => s.status === 'done').length,
    skippedStops: model.stops.filter((s) => s.status === 'skipped').length,
    activities: activities.length,
    completedActivities: activities.filter((s) => s.status === 'done').length,
    groups: model.groupById.size,
    plannedModes: [...modes].map(([mode, n]) => ({ mode, legs: n })).sort((a, b) => b.legs - a.legs || a.mode.localeCompare(b.mode)),
    undecidedLegs: legs.filter((l) => l.mode === 'unspecified').length,
  }
}

export type OutlineStep = {
  /** Stop name, or the group's name for a whole group. */
  label: string
  kind: 'stop' | 'group'
  /** Number of stops a group holds (1 for a stop). */
  size: number
  /** How you travel to the NEXT step (null for the last). */
  modeToNext: TransportMode | null
}

/** The itinerary at "collapsed" level, chapter by chapter, with the mode of each onward connection. */
export function journeyOutline(model: Pick<RouteModel, 'items' | 'legAfter'>): { section: RouteSection; steps: OutlineStep[] }[] {
  const out: { section: RouteSection; steps: OutlineStep[] }[] = []
  model.items.forEach((item, i) => {
    const lastStop = item.kind === 'stop' ? item.stop : item.stops[item.stops.length - 1]!
    const step: OutlineStep = {
      label: item.kind === 'stop' ? item.stop.name : item.group.name,
      kind: item.kind,
      size: item.kind === 'stop' ? 1 : item.stops.length,
      modeToNext: i < model.items.length - 1 ? (model.legAfter.get(lastStop.id)?.mode ?? 'unspecified') : null,
    }
    const cur = out[out.length - 1]
    if (cur?.section === item.section) cur.steps.push(step)
    else out.push({ section: item.section, steps: [step] })
  })
  return out
}
