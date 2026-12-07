/**
 * Visual layout of the canvas. Pure geometry: given the already-ordered route
 * (stops + groups), which groups this viewer has collapsed, and the saved
 * offsets, compute where everything is drawn.
 *
 * Direction of dependence is one-way: ORDER (route.ts) -> AUTO SLOT (here) ->
 * final position = slot + saved offset. Nothing computed from a position (saved
 * or dragged) is ever fed back into order, timing or eligibility.
 *
 * Coordinates: standalone stops, group containers and collapsed group cards are
 * absolute. A stop inside an EXPANDED group is positioned relative to its group
 * container (React Flow parent/child), so moving the group moves its contents.
 */
import type { GroupOffset, LayoutOffset, RouteItem, RouteSection, Stop, StopType } from './route'
import { SECTION_ORDER } from './route'

export const NODE_W = 168
/** Room for name, timing line and a status/duration line. */
export const NODE_H = 108
/** Gap between consecutive items on the main line. */
export const GAP_X = 96
/** Gap between stops inside an expanded group. */
export const GAP_IN = 72
export const REGION_PAD_X = 24
/** Gap between regions: chosen so a pair across a boundary is spaced like any other pair. */
export const REGION_GAP = GAP_X - 2 * REGION_PAD_X
export const REGION_HEADER_H = 92
/** Top of an expanded group container. */
export const GROUP_TOP = REGION_HEADER_H + 8
export const GROUP_HEADER_H = 48
export const GROUP_PAD_X = 20
/** y of the main line (row 0) — inside groups too, so connections stay straight. */
export const MAIN_Y = GROUP_TOP + GROUP_HEADER_H
const ROW_GAP = 56
export const ROW1_Y = MAIN_Y + NODE_H + ROW_GAP
export const REGION_H = ROW1_Y + NODE_H + 20 + 28
export const CARD_W = 184
export const CARD_H = 128
/** Extra space where a new calendar day starts, to hold the day separator. */
export const DAY_GAP = 40
const CARD_Y = MAIN_Y + NODE_H / 2 - CARD_H / 2

export interface Point {
  x: number
  y: number
}

export interface Region {
  section: RouteSection
  x: number
  y: number
  width: number
  height: number
  count: number
}

export interface GroupBox {
  groupId: string
  collapsed: boolean
  /** Auto slot (absolute) and final position = slot + group offset. */
  slot: Point
  position: Point
  width: number
  height: number
}

export interface CanvasLayout {
  /** Auto-layout slot per node id (stop or group). Relative to the group container for grouped stops. */
  slots: Map<string, Point>
  /** Slot + saved offset: where the node is drawn (same coordinate space as its slot). */
  positions: Map<string, Point>
  /** Group containers (expanded) and cards (collapsed), keyed by group id. */
  groups: Map<string, GroupBox>
  /** Stop id -> group id, for stops drawn inside an expanded group. */
  parentOf: Map<string, string>
  regions: Region[]
  /**
   * Day separators: x (absolute) of the vertical line drawn before the stop or
   * group where a new calendar day starts. Derived from the auto slots, so
   * dragging a card never changes a day.
   */
  dayMarkers: DayMarkerSlot[]
}

export interface DayMarkerSlot {
  /** The stop starting the day (the break), as given in `breaks`. */
  stopId: string
  x: number
  /** Set when the separator sits inside an expanded group (between two of its stops). */
  groupId: string | null
}

/** Activities hang below the main line, like a side trip from the route. */
export function rowFor(type: StopType): 0 | 1 {
  return type === 'activity' ? 1 : 0
}

function rowY(type: StopType): number {
  return rowFor(type) === 1 ? ROW1_Y : MAIN_Y
}

/** Breaks inside a group (not before its first stop: that separator is drawn outside the group). */
function innerBreaks(stops: readonly Stop[], breaks: ReadonlySet<string>): number {
  return stops.filter((s, i) => i > 0 && breaks.has(s.id)).length
}

export function expandedGroupSize(stops: readonly Stop[], breaks: ReadonlySet<string> = new Set()): { width: number; height: number } {
  const n = Math.max(stops.length, 1)
  const width = GROUP_PAD_X * 2 + n * NODE_W + (n - 1) * GAP_IN + innerBreaks(stops, breaks) * DAY_GAP
  const lowest = stops.some((s) => rowFor(s.node_type) === 1) ? ROW1_Y : MAIN_Y
  return { width, height: lowest + NODE_H + 20 - GROUP_TOP }
}

export function computeLayout(
  items: readonly RouteItem[],
  offsets: readonly LayoutOffset[] = [],
  groupOffsets: readonly GroupOffset[] = [],
  collapsed: ReadonlySet<string> = new Set(),
  /** Stop ids where a new calendar day starts (timing.dayBreaks). */
  breaks: ReadonlySet<string> = new Set(),
): CanvasLayout {
  const offsetById = new Map(offsets.map((o) => [o.stop_id, o]))
  const groupOffsetById = new Map(groupOffsets.map((o) => [o.group_id, o]))
  const slots = new Map<string, Point>()
  const positions = new Map<string, Point>()
  const groups = new Map<string, GroupBox>()
  const parentOf = new Map<string, string>()
  const regions: Region[] = []
  const dayMarkers: DayMarkerSlot[] = []

  const place = (id: string, slot: Point, o: { dx: number; dy: number } | undefined) => {
    slots.set(id, slot)
    positions.set(id, { x: slot.x + (o?.dx ?? 0), y: slot.y + (o?.dy ?? 0) })
  }

  let cursor = 0
  for (const section of SECTION_ORDER) {
    const inSection = items.filter((i) => i.section === section)
    let x = cursor + REGION_PAD_X
    let count = 0
    inSection.forEach((item, i) => {
      const gap = i > 0 ? GAP_X : 0
      x += gap
      const first = item.kind === 'stop' ? item.stop : item.stops[0]!
      if (breaks.has(first.id)) {
        // Make room and centre the separator in the widened gap.
        x += DAY_GAP
        const before = i > 0 ? gap + DAY_GAP : REGION_PAD_X + DAY_GAP
        dayMarkers.push({ stopId: first.id, x: x - before / 2, groupId: null })
      }
      if (item.kind === 'stop') {
        place(item.stop.id, { x, y: rowY(item.stop.node_type) }, offsetById.get(item.stop.id))
        x += NODE_W
        count += 1
        return
      }
      const gid = item.group.id
      const go = groupOffsetById.get(gid)
      count += item.stops.length
      if (collapsed.has(gid)) {
        const slot = { x, y: CARD_Y }
        place(gid, slot, go)
        groups.set(gid, { groupId: gid, collapsed: true, slot, position: positions.get(gid)!, width: CARD_W, height: CARD_H })
        x += CARD_W
        return
      }
      const size = expandedGroupSize(item.stops, breaks)
      const slot = { x, y: GROUP_TOP }
      place(gid, slot, go)
      groups.set(gid, { groupId: gid, collapsed: false, slot, position: positions.get(gid)!, ...size })
      let lx = GROUP_PAD_X
      item.stops.forEach((stop, j) => {
        if (j > 0) {
          lx += GAP_IN
          if (breaks.has(stop.id)) {
            lx += DAY_GAP
            // Relative to the group, so the separator travels with a dragged group.
            dayMarkers.push({ stopId: stop.id, x: lx - (GAP_IN + DAY_GAP) / 2, groupId: gid })
          }
        }
        parentOf.set(stop.id, gid)
        place(stop.id, { x: lx, y: rowY(stop.node_type) - GROUP_TOP }, offsetById.get(stop.id))
        lx += NODE_W
      })
      x += size.width
    })
    // Width follows content: nothing is fixed.
    const width = Math.max(x + REGION_PAD_X - cursor, REGION_PAD_X * 2 + NODE_W)
    regions.push({ section, x: cursor, y: 0, width, height: REGION_H, count })
    cursor += width + REGION_GAP
  }
  return { slots, positions, groups, parentOf, regions, dayMarkers }
}

/** Offset that makes a node sit at `position`, given its auto slot (same coordinate space). */
export function offsetFor(slot: Point, position: Point): { dx: number; dy: number } {
  return { dx: Math.round(position.x - slot.x), dy: Math.round(position.y - slot.y) }
}

/** Bounding box of a set of rectangles (for fit-to-section / fit-to-group). */
export function boundsOf(rects: readonly { x: number; y: number; width: number; height: number }[]) {
  if (rects.length === 0) return null
  const x1 = Math.min(...rects.map((r) => r.x))
  const y1 = Math.min(...rects.map((r) => r.y))
  const x2 = Math.max(...rects.map((r) => r.x + r.width))
  const y2 = Math.max(...rects.map((r) => r.y + r.height))
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }
}
