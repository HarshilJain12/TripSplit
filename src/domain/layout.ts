/**
 * Visual layout of the canvas. Pure geometry: given the already-ordered stops
 * and the saved per-stop offsets, compute where everything is drawn.
 *
 * Direction of dependence is one-way: ORDER (route.ts) -> AUTO SLOT (here) ->
 * final position = slot + saved offset. Nothing computed from a position (saved
 * or dragged) is ever fed back into order, timing or eligibility.
 */
import type { LayoutOffset, RouteSection, Stop, StopType } from './route'
import { SECTION_ORDER } from './route'

export const NODE_W = 168
export const NODE_H = 96
/** Distance between the left edges of two consecutive stops, minus the node width. */
export const GAP_X = 96
export const REGION_PAD_X = 24
/** Gap between regions: chosen so a stop pair across a boundary is spaced like any other pair. */
export const REGION_GAP = GAP_X - 2 * REGION_PAD_X
export const REGION_HEADER_H = 92
export const REGION_H = 420
const ROW_Y = [REGION_HEADER_H + 40, REGION_HEADER_H + 40 + NODE_H + 70] as const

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

export interface CanvasLayout {
  /** Auto-layout slot (top-left) per stop id. */
  slots: Map<string, Point>
  /** Slot + saved offset: where the node is actually drawn. */
  positions: Map<string, Point>
  regions: Region[]
}

/** Activities hang below the main line, like a side trip from the route. */
export function rowFor(type: StopType): 0 | 1 {
  return type === 'activity' ? 1 : 0
}

export function computeLayout(stops: readonly Stop[], offsets: readonly LayoutOffset[] = []): CanvasLayout {
  const offsetById = new Map(offsets.map((o) => [o.stop_id, o]))
  const slots = new Map<string, Point>()
  const positions = new Map<string, Point>()
  const regions: Region[] = []

  let cursor = 0
  for (const section of SECTION_ORDER) {
    const inSection = stops.filter((s) => s.section === section)
    const n = inSection.length
    // Width follows content: padding + n nodes + (n - 1) gaps. Nothing is fixed.
    const width = REGION_PAD_X * 2 + Math.max(n, 1) * NODE_W + Math.max(n - 1, 0) * GAP_X
    inSection.forEach((stop, i) => {
      const slot = { x: cursor + REGION_PAD_X + i * (NODE_W + GAP_X), y: ROW_Y[rowFor(stop.node_type)] }
      slots.set(stop.id, slot)
      const o = offsetById.get(stop.id)
      positions.set(stop.id, { x: slot.x + (o?.dx ?? 0), y: slot.y + (o?.dy ?? 0) })
    })
    regions.push({ section, x: cursor, y: 0, width, height: REGION_H, count: n })
    cursor += width + REGION_GAP
  }
  return { slots, positions, regions }
}

/** Offset that makes a node sit at `position`, given its auto slot. */
export function offsetFor(slot: Point, position: Point): { dx: number; dy: number } {
  return { dx: Math.round(position.x - slot.x), dy: Math.round(position.y - slot.y) }
}

/** Bounding box of a set of rectangles (for fit-to-section). */
export function boundsOf(rects: readonly { x: number; y: number; width: number; height: number }[]) {
  if (rects.length === 0) return null
  const x1 = Math.min(...rects.map((r) => r.x))
  const y1 = Math.min(...rects.map((r) => r.y))
  const x2 = Math.max(...rects.map((r) => r.x + r.width))
  const y2 = Math.max(...rects.map((r) => r.y + r.height))
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }
}
