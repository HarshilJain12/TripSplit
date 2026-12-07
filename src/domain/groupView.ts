/**
 * Presentation-level mapping of REAL legs onto what the canvas draws, given the
 * groups this viewer has collapsed. Nothing here is persisted and no leg is ever
 * created, merged or renamed: a collapsed group simply borrows the endpoints of
 * the real legs that enter its first stop and leave its last stop.
 *
 *   IIT Patna → Station → Hotel → Market → Manali    (real legs L1..L4)
 *   Delhi collapsed:  IIT Patna →(L1)→ [Delhi] →(L4)→ Manali
 *   L2, L3 are hidden (still exist, unchanged).
 */
import type { Leg, RouteModel, Stop } from './route'

export type VisibleLeg = {
  leg: Leg
  /** Canvas node the line starts / ends at: a stop id, or a collapsed group's id. */
  source: string
  target: string
  /** The real physical stops the leg joins (what the details panel edits). */
  from: Stop
  to: Stop
}

/** The node that represents a stop on screen. */
export function nodeIdForStop(stop: Pick<Stop, 'id' | 'group_id'>, collapsed: ReadonlySet<string>): string {
  return stop.group_id && collapsed.has(stop.group_id) ? stop.group_id : stop.id
}

/**
 * Legs to draw, in itinerary order. A leg whose two ends fall inside the same
 * collapsed group is hidden (not deleted). Every other leg keeps its own id.
 */
export function visibleLegs(model: RouteModel, collapsed: ReadonlySet<string>): VisibleLeg[] {
  const out: VisibleLeg[] = []
  for (const from of model.stops) {
    const leg = model.legAfter.get(from.id)
    const to = leg && model.stopById.get(leg.to_stop_id)
    if (!leg || !to) continue
    const source = nodeIdForStop(from, collapsed)
    const target = nodeIdForStop(to, collapsed)
    if (source === target) continue
    out.push({ leg, source, target, from, to })
  }
  return out
}

/** Legs hidden inside collapsed groups (for tests and the summary card). */
export function hiddenLegs(model: RouteModel, collapsed: ReadonlySet<string>): Leg[] {
  const shown = new Set(visibleLegs(model, collapsed).map((v) => v.leg.id))
  return [...model.legAfter.values()].filter((l) => !shown.has(l.id))
}
