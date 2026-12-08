import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  ViewportPortal,
  type EdgeTypes,
  type Node,
  type NodeTypes,
  type OnNodesChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { AlertTriangle, ChevronsDownUp, ChevronsUpDown, Columns3, LayoutGrid, Maximize, MapPinned, Minus, Pause, Play, Plus, Rows3 } from 'lucide-react'
import { boundsOf, computeLayout, computeVerticalLayout, GROUP_TOP, MAIN_Y, NODE_H, NODE_W, offsetFor, REGION_H, type Point } from '@/domain/layout'
import { setCanvasOrientation, useCanvasOrientation } from '@/lib/canvasOrientation'
import { visibleLegs } from '@/domain/groupView'
import type { RouteSection } from '@/domain/route'
import {
  dayBreaks,
  groupDateSummary,
  journeyTiming,
  legTimingLabel,
  stayDuration,
  stopTimingLabel,
  timingWarnings,
} from '@/domain/timing'
import { SECTION_LABEL } from '@/domain/transport'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { CanvasActionsContext, type CanvasActions } from './canvasActions'
import { DayMarkerNode, type DayMarkerFlowNode } from './DayMarkerNode'
import { GroupCardNode, GroupContainerNode, type GroupCardFlowNode, type GroupFlowNode } from './GroupNode'
import { LegEdge, type LegFlowEdge } from './LegEdge'
import { RegionNode, type RegionFlowNode } from './RegionNode'
import { useRoute } from './routeContext'
import { useRoutePeople } from './participants'
import { useRouteSpend } from '@/features/expenses/routeSpend'
import { StopNode, type StopFlowNode } from './StopNode'
import { CompassRose } from './journalArt'
import { inferScene } from './journalScene'
import { FIT_CANVAS_EVENT, FOCUS_CANVAS_EVENT, type CanvasFocus } from '@/features/tour/tourSteps'

const nodeTypes: NodeTypes = { stop: StopNode, region: RegionNode, groupBox: GroupContainerNode, groupCard: GroupCardNode, dayMarker: DayMarkerNode }

/** Day separators: the flag sits in the strip under the chapter title, the line runs to the bottom of the chapter. */
// Day labels sit high in the chapter (its title is drawn above the page), clear of Polaroids and group pages.
const MARKER_TOP = 22
const MARKER_H = REGION_H - 12 - MARKER_TOP
const FLAG_H = 36
/** Room above the chapters for their handwritten titles (drawn just above each chapter page). */
const FIT_PADDING = { top: '72px', bottom: '5%', x: '5%' } as const
/** Phone layout: room above a chapter for its title when scrolling to it. */
const TITLE_ROOM = 100
const edgeTypes: EdgeTypes = { leg: LegEdge }

export type Selection = { kind: 'stop' | 'leg' | 'group'; id: string } | null

type AnyNode = StopFlowNode | RegionFlowNode | GroupFlowNode | GroupCardFlowNode | DayMarkerFlowNode

type Props = {
  selection: Selection
  onSelect: (selection: Selection) => void
  onInsertAfter: (stopId: string) => void
  onAddStop: () => void
  onAddGroup: () => void
  onAddToGroup: (groupId: string) => void
  onNotice: (message: string) => void
  /** Groups this viewer has collapsed (local to this device). */
  collapsed: ReadonlySet<string>
  onToggleGroup: (groupId: string, value?: boolean) => void
  onSetAllGroups: (collapse: boolean) => void
  /** Pan/zoom to this stop once it exists in the layout (e.g. right after adding it). */
  focus: { stopId: string; nonce: number } | null
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

function CanvasBody({
  selection,
  onSelect,
  onInsertAfter,
  onAddStop,
  onAddGroup,
  onAddToGroup,
  onNotice,
  collapsed,
  onToggleGroup,
  onSetAllGroups,
  focus,
}: Props) {
  const route = useRoute()
  const { trip } = useTripWorkspace()
  const rf = useReactFlow()
  const { zoom } = useViewport()
  const snapshot = route.snapshot!
  const model = route.model!
  const { canEdit, busy } = route
  const [animate, setAnimate] = useState(() => !prefersReducedMotion())
  // Phone layout (top to bottom) or computer layout (left to right): this device's choice.
  const orientation = useCanvasOrientation()
  const vertical = orientation === 'vertical'
  const frameRef = useRef<HTMLDivElement>(null)

  const tz = trip.timezone
  // Calendar-day partitions come from the stops' DATES in itinerary order (trip timezone),
  // never from canvas coordinates.
  const breaks = useMemo(() => dayBreaks(model.stops, tz, trip.start_date, trip.end_date), [model, tz, trip.start_date, trip.end_date])
  const breakIds = useMemo(() => new Set(breaks.map((b) => b.stopId)), [breaks])
  // Saved drag offsets belong to the left-to-right layout; the phone layout is always automatic.
  const layout = useMemo(
    () =>
      vertical
        ? computeVerticalLayout(model.items, collapsed, breakIds)
        : computeLayout(model.items, snapshot.layout, snapshot.group_layout, collapsed, breakIds),
    [vertical, model, snapshot.layout, snapshot.group_layout, collapsed, breakIds],
  )
  const warnings = useMemo(() => timingWarnings(model, tz, trip.start_date, trip.end_date), [model, tz, trip.start_date, trip.end_date])
  // Decoration only: a generic scene per group (from its name / stop kinds) and its number on the canvas.
  const scenes = useMemo(() => {
    const out = new Map<string, { scene: ReturnType<typeof inferScene>; index: number }>()
    let index = 0
    for (const item of model.items)
      if (item.kind === 'group') out.set(item.group.id, { scene: inferScene(item.group.name, item.stops.map((s) => s.subtype), item.stops.map((s) => s.name)), index: ++index })
    return out
  }, [model])
  // The map paper extends well past the journey so panning never reaches its edge.
  const sheet = useMemo(() => {
    const b = boundsOf(layout.regions)
    if (!b) return null
    return { x: b.x - 2400, y: b.y - 1600, width: b.width + 4800, height: b.height + 3200, compassX: b.x + 4, compassY: b.y + b.height + 18 }
  }, [layout.regions])
  const rangeTexts = useMemo(() => {
    const out = new Map<string, string | null>()
    for (const [id, stops] of model.groupStops) out.set(id, groupDateSummary(stops, tz, trip.start_date))
    return out
  }, [model, tz, trip.start_date])

  // Who takes part in each stop / journey (derived from travel dates + explicit lists).
  const people = useRoutePeople(model)
  // Actual spend (from the ledger) and estimates per stop / journey / group — never "₹0".
  const spend = useRouteSpend(model)

  // While dragging, the node's live position is held here — locally only, no writes.
  // It is tied to the layout it started from, so it vanishes as soon as the saved layout arrives.
  const [drag, setDrag] = useState<{ layout: typeof layout; map: Record<string, Point> } | null>(null)
  const overrides = drag && drag.layout === layout ? drag.map : null

  const nodes = useMemo(() => {
    const out: AnyNode[] = layout.regions.map((r) => ({
      id: `region-${r.section}`,
      type: 'region' as const,
      position: { x: r.x, y: r.y },
      width: r.width,
      height: r.height,
      data: { section: r.section, count: r.count },
      draggable: false,
      selectable: false,
      focusable: false,
      connectable: false,
      deletable: false,
      zIndex: -1,
    }))
    const stopNode = (stopId: string, parentId?: string): StopFlowNode => {
      const stop = model.stopById.get(stopId)!
      return {
        id: stop.id,
        type: 'stop',
        position: overrides?.[stop.id] ?? layout.positions.get(stop.id)!,
        width: NODE_W,
        height: NODE_H,
        ...(parentId ? { parentId, extent: 'parent' as const } : {}),
        data: {
          stop,
          timeText: stopTimingLabel(stop, tz),
          durationText: stayDuration(stop, tz),
          warnings: (warnings.stops.get(stop.id) ?? []).map((w) => w.message),
          people: people.get(stop.id) ?? null,
          spend: spend.get(stop.id) ?? null,
        },
        draggable: canEdit && !busy && !vertical,
        selected: selection?.kind === 'stop' && selection.id === stop.id,
        connectable: false,
        deletable: false,
        zIndex: parentId ? 3 : 2,
        ariaLabel: `${stop.name}${parentId ? ` (in ${model.groupById.get(parentId)?.name ?? 'a group'})` : ''}.`,
      }
    }
    for (const item of model.items) {
      if (item.kind === 'stop') {
        out.push(stopNode(item.stop.id))
        continue
      }
      const box = layout.groups.get(item.group.id)!
      const common = {
        id: item.group.id,
        position: overrides?.[item.group.id] ?? box.position,
        width: box.width,
        height: box.height,
        data: {
          group: item.group,
          stopCount: item.stops.length,
          rangeText: rangeTexts.get(item.group.id) ?? null,
          spend: spend.get(item.group.id) ?? null,
          scene: scenes.get(item.group.id)?.scene ?? 'journey',
          index: scenes.get(item.group.id)?.index ?? 0,
        },
        draggable: canEdit && !busy && !vertical,
        selected: selection?.kind === 'group' && selection.id === item.group.id,
        connectable: false,
        deletable: false,
      }
      if (box.collapsed) {
        out.push({ ...common, type: 'groupCard', zIndex: 2, ariaLabel: `${item.group.name}, collapsed location group.` })
      } else {
        // Parent before children (React Flow requirement). Only the header drags the group.
        out.push({ ...common, type: 'groupBox', zIndex: 0, dragHandle: '.group-drag-handle', ariaLabel: `${item.group.name}, location group.` })
        for (const stop of item.stops) out.push(stopNode(stop.id, item.group.id))
      }
    }
    const labelOf = new Map(breaks.map((b) => [b.stopId, b.label]))
    if (vertical) {
      // Top to bottom: each day divider is a line across the page (or across the group's page).
      const pageW = layout.regions[0]?.width ?? NODE_W
      for (const m of layout.dayMarkers) {
        const box = m.groupId ? layout.groups.get(m.groupId) : undefined
        out.push({
          id: `day-${m.stopId}`,
          type: 'dayMarker',
          position: box ? { x: box.position.x + 10, y: box.position.y + m.y } : { x: 10, y: m.y },
          width: (box ? box.width : pageW) - 20,
          height: 2,
          data: { label: labelOf.get(m.stopId) ?? '', segments: [] },
          draggable: false,
          selectable: false,
          focusable: false,
          connectable: false,
          deletable: false,
          zIndex: 1,
        })
      }
      return out
    }
    for (const m of layout.dayMarkers) {
      const box = m.groupId ? layout.groups.get(m.groupId) : undefined
      const gp = box ? (overrides?.[box.groupId] ?? box.position) : null
      const segments = box
        ? [
            { top: FLAG_H, bottom: GROUP_TOP - MARKER_TOP },
            { top: MAIN_Y - MARKER_TOP - 6, bottom: MARKER_H },
          ]
        : [{ top: FLAG_H, bottom: MARKER_H }]
      out.push({
        id: `day-${m.stopId}`,
        type: 'dayMarker',
        // Inside an expanded group the separator travels with the group.
        position: box && gp ? { x: gp.x + m.x, y: MARKER_TOP + (gp.y - box.slot.y) } : { x: m.x, y: MARKER_TOP },
        width: 2,
        height: MARKER_H,
        data: { label: labelOf.get(m.stopId) ?? '', segments },
        draggable: false,
        selectable: false,
        focusable: false,
        connectable: false,
        deletable: false,
        zIndex: 1,
      })
    }
    return out
  }, [layout, model, overrides, selection, canEdit, busy, tz, rangeTexts, warnings, breaks, people, spend, scenes, vertical])

  const edges = useMemo<LegFlowEdge[]>(
    () =>
      visibleLegs(model, collapsed).map((v) => ({
        id: v.leg.id,
        type: 'leg' as const,
        source: v.source,
        target: v.target,
        // The details panel and "+" always act on the REAL stops this leg joins.
        data: {
          leg: v.leg,
          fromName: v.from.name,
          toName: v.to.name,
          timing: journeyTiming(v.leg, tz),
          timingText: legTimingLabel(v.leg, tz),
          warnings: (warnings.legs.get(v.leg.id) ?? []).map((w) => w.message),
          people: people.get(v.leg.id) ?? null,
          spend: spend.get(v.leg.id) ?? null,
        },
        selected: selection?.kind === 'leg' && selection.id === v.leg.id,
        focusable: true,
        deletable: false,
        zIndex: 1,
      })),
    [model, collapsed, selection, tz, warnings, people, spend],
  )

  const onNodesChange = useCallback<OnNodesChange<AnyNode>>(
    (changes) => {
      for (const c of changes.getByType('position')) {
        if (c.dragging && c.position) {
          const position = c.position
          setDrag((prev) => ({
            layout,
            map: { ...(prev && prev.layout === layout ? prev.map : {}), [c.id]: position },
          }))
        }
      }
    },
    [layout],
  )

  // One write, at the END of the gesture. Position only — never order, time, group or eligibility.
  const onNodeDragStop = useCallback(
    (_: unknown, node: Node) => {
      const snapBack = (r: { ok: boolean; error?: string }) => {
        if (!r.ok) {
          setDrag(null) // snap back to what the database has
          if (r.error) onNotice(r.error)
        }
      }
      if (node.type === 'stop') {
        const slot = layout.slots.get(node.id)
        if (!slot) return
        const next = offsetFor(slot, node.position)
        const saved = snapshot.layout.find((l) => l.stop_id === node.id)
        if (next.dx === (saved?.dx ?? 0) && next.dy === (saved?.dy ?? 0)) return setDrag(null)
        void route.savePositions([{ stop_id: node.id, ...next }]).then(snapBack)
      } else if (node.type === 'groupBox' || node.type === 'groupCard') {
        const box = layout.groups.get(node.id)
        if (!box) return
        const next = offsetFor(box.slot, node.position)
        const saved = snapshot.group_layout.find((g) => g.group_id === node.id)
        if (next.dx === (saved?.dx ?? 0) && next.dy === (saved?.dy ?? 0)) return setDrag(null)
        void route.saveGroupPosition(node.id, next.dx, next.dy).then(snapBack)
      }
    },
    [layout, snapshot.layout, snapshot.group_layout, route, onNotice],
  )

  /** Absolute canvas position of a stop (children are stored relative to their group). */
  const absolute = useCallback(
    (stopId: string): Point | null => {
      const p = layout.positions.get(stopId)
      if (!p) return null
      const parent = layout.parentOf.get(stopId)
      const box = parent ? layout.groups.get(parent) : undefined
      return box ? { x: box.position.x + p.x, y: box.position.y + p.y } : p
    },
    [layout],
  )

  // Bring a freshly added stop into view (expanding its group on this screen if needed).
  const handledFocus = useRef(0)
  useEffect(() => {
    if (!focus || handledFocus.current === focus.nonce) return
    const stop = model.stopById.get(focus.stopId)
    if (!stop) return
    if (stop.group_id && collapsed.has(stop.group_id)) {
      onToggleGroup(stop.group_id, false)
      return // runs again once the expanded layout exists
    }
    const p = absolute(focus.stopId)
    if (!p) return
    handledFocus.current = focus.nonce
    void rf.setCenter(p.x + NODE_W / 2, p.y + NODE_H / 2, { zoom: Math.max(rf.getZoom(), 0.8), duration: 400 })
  }, [focus, model, collapsed, onToggleGroup, absolute, rf])

  /**
   * Phone layout: show the page at a width that fits the screen, scrolled so that flow-y
   * `top` sits at the top of the frame (fitting a long journey whole would make it unreadable).
   */
  const showFromTop = useCallback(
    (top: number, animated = true) => {
      const frame = frameRef.current
      const pageW = layout.regions[0]?.width
      if (!frame || !pageW) return
      const w = frame.clientWidth
      const zoom = Math.max(0.5, Math.min(1.1, (w - 24) / pageW))
      const still = !animated || prefersReducedMotion()
      void rf.setViewport({ x: (w - pageW * zoom) / 2, y: -top * zoom + 12, zoom }, { duration: still ? 0 : 400 })
    },
    [layout.regions, rf],
  )
  const showStart = useCallback(
    (animated = true) => showFromTop((layout.regions[0]?.y ?? 0) - TITLE_ROOM, animated),
    [layout.regions, showFromTop],
  )
  // Entering the phone layout (or opening the canvas in it) starts at the top of the journey.
  const startedVertical = useRef(false)
  useEffect(() => {
    if (!vertical) {
      startedVertical.current = false
      return
    }
    if (startedVertical.current || layout.regions.length === 0) return
    startedVertical.current = true
    showStart(false)
  }, [vertical, layout.regions, showStart])
  // Back to the computer layout: frame the whole journey again.
  const wasVertical = useRef(vertical)
  useEffect(() => {
    if (wasVertical.current && !vertical) void rf.fitView({ padding: FIT_PADDING, maxZoom: 1, minZoom: 0.55 })
    wasVertical.current = vertical
  }, [vertical, rf])

  const jumpTo = (section: RouteSection) => {
    const r = layout.regions.find((x) => x.section === section)
    if (!r) return
    if (vertical) return showFromTop(r.y - TITLE_ROOM)
    void rf.fitBounds({ x: r.x, y: r.y - 72, width: r.width, height: r.height + 72 }, { padding: '5%', duration: 400 })
  }
  const jumpToGroup = (groupId: string) => {
    const box = layout.groups.get(groupId)
    if (!box) return
    if (vertical) return showFromTop(box.position.y - 24)
    void rf.fitBounds(boundsOf([{ ...box.position, width: box.width, height: box.height }])!, { padding: '8%', duration: 400 })
  }

  // The guided tour asks to frame the whole journey (a view change only; nothing is saved).
  useEffect(() => {
    const fit = () => {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      void rf.fitView({ padding: FIT_PADDING, maxZoom: 1, duration: still ? 0 : 400 })
    }
    // …or to bring one item to the middle at a readable size (at most 90%, and never so big it
    // fills more than ~60% of the canvas).
    const focus = (e: Event) => {
      const d = (e as CustomEvent<CanvasFocus>).detail
      if (!d) return
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const z = rf.getZoom()
      const zoom = Math.max(0.3, Math.min(0.9, (z * 0.6 * d.frameW) / Math.max(d.w, 1), (z * 0.6 * d.frameH) / Math.max(d.h, 1)))
      const p = rf.screenToFlowPosition({ x: d.x, y: d.y })
      void rf.setCenter(p.x, p.y, { zoom, duration: still ? 0 : 400 })
    }
    window.addEventListener(FIT_CANVAS_EVENT, fit)
    window.addEventListener(FOCUS_CANVAS_EVENT, focus)
    return () => {
      window.removeEventListener(FIT_CANVAS_EVENT, fit)
      window.removeEventListener(FOCUS_CANVAS_EVENT, focus)
    }
  }, [rf])

  const groupIds = useMemo(() => [...model.groupById.keys()], [model])
  const warnedStops = model.stops.filter((st) => warnings.stops.has(st.id))
  const warnedLegs = model.stops.map((st) => model.legAfter.get(st.id)).filter((l) => !!l && warnings.legs.has(l.id))
  const warningCount = warnedStops.length + warnedLegs.length
  const showFirstWarning = () => {
    const st = warnedStops[0]
    if (st) {
      onSelect({ kind: 'stop', id: st.id })
      const p = absolute(st.id)
      if (p && !(st.group_id && collapsed.has(st.group_id))) void rf.setCenter(p.x + NODE_W / 2, p.y + NODE_H / 2, { zoom: Math.max(rf.getZoom(), 0.8), duration: 400 })
    } else if (warnedLegs[0]) onSelect({ kind: 'leg', id: warnedLegs[0].id })
  }
  const anyExpanded = groupIds.some((id) => !collapsed.has(id))

  const actions = useMemo<CanvasActions>(
    () => ({
      canEdit,
      busy,
      animate,
      onInsertAfter,
      onSelectStop: (id) => onSelect({ kind: 'stop', id }),
      onSelectLeg: (id) => onSelect({ kind: 'leg', id }),
      onSelectGroup: (id) => onSelect({ kind: 'group', id }),
      onToggleGroup: (id) => onToggleGroup(id),
      onAddToGroup,
    }),
    [canEdit, busy, animate, onInsertAfter, onSelect, onToggleGroup, onAddToGroup],
  )

  const toolBtn = 'inline-flex min-h-11 items-center gap-1.5 rounded-md px-2.5 text-sm font-semibold text-forest hover:bg-forest/10 disabled:opacity-60'

  return (
    <CanvasActionsContext.Provider value={actions}>
      {/* Shared arrowhead for every connection (direction of travel). */}
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <marker id="ts-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto">
            <path d="M1,1 L9,5 L1,9" fill="none" stroke="#4a3828" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </marker>
        </defs>
      </svg>
      <div className="flex h-full min-h-0 flex-col">
        {/* One row; scrolls sideways on narrow screens instead of eating the canvas. */}
        <div className="flex shrink-0 items-center gap-x-2 overflow-x-auto whitespace-nowrap border-b border-line bg-paper px-3 py-1.5 [&>*]:shrink-0">
          {canEdit && (
            <>
              <button
                type="button"
                data-tour="add-stop"
                onClick={onAddStop}
                disabled={busy}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-forest px-3 text-sm font-semibold text-paper hover:bg-forest-deep disabled:opacity-60"
              >
                <Plus className="size-4" aria-hidden="true" /> Add stop
              </button>
              <button
                type="button"
                data-tour="add-group"
                onClick={onAddGroup}
                disabled={busy}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-terracotta/60 bg-surface px-3 text-sm font-semibold text-terracotta-deep hover:bg-terracotta/10 disabled:opacity-60"
              >
                <MapPinned className="size-4" aria-hidden="true" /> Add <span className="hidden sm:inline">location</span> group
              </button>
            </>
          )}
          <nav aria-label="Jump to a chapter or place" data-tour="chapters" className="flex items-center gap-1">
            <span className="mr-1 hidden text-xs font-semibold uppercase tracking-wider text-ink-muted sm:inline">Jump to</span>
            {(['departure', 'exploration', 'return'] as const).map((s) => (
              <button key={s} type="button" onClick={() => jumpTo(s)} className={toolBtn}>
                {SECTION_LABEL[s].title}
              </button>
            ))}
            {groupIds.length > 0 && (
              <label className="inline-flex min-h-11 items-center">
                <span className="sr-only">Jump to a location group</span>
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) jumpToGroup(e.target.value)
                  }}
                  className="min-h-11 rounded-md border border-line-strong bg-surface px-2 text-sm font-semibold text-forest"
                >
                  <option value="">Places…</option>
                  {model.items
                    .filter((i) => i.kind === 'group')
                    .map((i) => (
                      <option key={i.group.id} value={i.group.id}>
                        {i.group.name} ({i.stops.length})
                      </option>
                    ))}
                </select>
              </label>
            )}
          </nav>
          {warningCount > 0 && (
            <button
              type="button"
              onClick={showFirstWarning}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2.5 text-sm font-semibold text-mustard-deep hover:bg-mustard/15"
              title="Schedule warnings never block saving. Open the first one."
            >
              <AlertTriangle className="size-4" aria-hidden="true" /> {warningCount} schedule {warningCount === 1 ? 'warning' : 'warnings'}
            </button>
          )}
          {groupIds.length > 0 && (
            <button type="button" onClick={() => onSetAllGroups(anyExpanded)} className={toolBtn} title="Only changes your own view">
              {anyExpanded ? <ChevronsDownUp className="size-4" aria-hidden="true" /> : <ChevronsUpDown className="size-4" aria-hidden="true" />}
              {anyExpanded ? 'Collapse all' : 'Expand all'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCanvasOrientation(vertical ? 'horizontal' : 'vertical')}
            className={toolBtn}
            data-tour="layout-switch"
            title={vertical ? 'Switch to the computer layout: the journey runs left to right' : 'Switch to the phone layout: the journey runs top to bottom'}
          >
            {vertical ? <Columns3 className="size-4" aria-hidden="true" /> : <Rows3 className="size-4" aria-hidden="true" />}
            {vertical ? 'Computer layout' : 'Phone layout'}
          </button>
        </div>

        <div ref={frameRef} className="min-h-0 flex-1">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onNodeDragStop={onNodeDragStop}
            onNodeClick={(_, node) => {
              if (node.type === 'stop') onSelect({ kind: 'stop', id: node.id })
              else if (node.type === 'groupCard') onSelect({ kind: 'group', id: node.id })
            }}
            onEdgeClick={(_, edge) => onSelect({ kind: 'leg', id: edge.id })}
            onPaneClick={() => onSelect(null)}
            fitView={!vertical}
            // Phone layout: start at the top of the journey once the canvas is ready.
            onInit={() => {
              if (vertical) showStart(false)
            }}
            fitViewOptions={{ padding: FIT_PADDING, maxZoom: 1, minZoom: 0.55 }}
            // Phone layout: the mouse wheel / two-finger scroll moves down the page; pinch still zooms.
            panOnScroll={vertical}
            zoomOnScroll={!vertical}
            minZoom={0.2}
            maxZoom={1.75}
            nodesConnectable={false}
            edgesReconnectable={false}
            deleteKeyCode={null}
            selectionKeyCode={null}
            multiSelectionKeyCode={null}
            zoomOnDoubleClick={false}
            aria-label={vertical ? 'Trip canvas, top to bottom. Drag or scroll to move, pinch to zoom.' : 'Trip canvas. Drag to pan, pinch or scroll to zoom.'}
            className="canvas-paper"
          >
            {/* Decorative map paper + compass: pans and zooms with the journey, never takes a click. */}
            {sheet && (
              <ViewportPortal>
                <div aria-hidden="true" className="map-sheet" style={{ left: sheet.x, top: sheet.y, width: sheet.width, height: sheet.height }} />
                <div aria-hidden="true" className="pointer-events-none absolute opacity-80" style={{ left: sheet.compassX, top: sheet.compassY }}>
                  <CompassRose size={128} />
                </div>
              </ViewportPortal>
            )}
            <MiniMap
              pannable
              zoomable
              position="bottom-right"
              style={{ width: 150, height: 90, marginBottom: 60, background: '#f8efdc', border: '1px solid #b39b78' }}
              className="!hidden lg:!block"
              nodeColor={(n) =>
                n.type === 'region' || n.type === 'dayMarker' ? 'transparent' : n.type === 'groupBox' ? 'rgba(164,92,67,0.16)' : n.type === 'groupCard' ? '#a45c43' : '#3f5568'
              }
              nodeStrokeWidth={0}
              maskColor="rgba(236,223,195,0.72)"
              ariaLabel="Overview of the whole journey"
            />
            <Panel position="bottom-left">
              <div role="group" aria-label="Zoom" data-tour="zoom-controls" className="flex items-center rounded-md border border-line-strong bg-surface shadow-card">
                <button
                  type="button"
                  onClick={() => void rf.zoomOut({ duration: 200 })}
                  aria-label="Zoom out"
                  className="inline-flex size-11 items-center justify-center text-forest hover:bg-forest/10"
                >
                  <Minus className="size-4" aria-hidden="true" />
                </button>
                <span className="hidden w-12 text-center text-sm font-semibold tabular-nums text-forest sm:inline" aria-live="polite">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => void rf.zoomIn({ duration: 200 })}
                  aria-label="Zoom in"
                  className="inline-flex size-11 items-center justify-center text-forest hover:bg-forest/10"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => (vertical ? showStart() : void rf.fitView({ padding: FIT_PADDING, maxZoom: 1, duration: 400 }))}
                  aria-label={vertical ? 'Back to the start of the journey' : 'Fit the whole journey'}
                  title={vertical ? 'Back to the start of the journey' : 'Fit the whole journey'}
                  className="inline-flex size-11 items-center justify-center border-l border-line text-forest hover:bg-forest/10"
                >
                  <Maximize className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setAnimate((a) => !a)}
                  aria-pressed={animate}
                  aria-label={animate ? 'Turn off vehicle motion' : 'Turn on vehicle motion'}
                  title={animate ? 'Vehicle motion on (selected connection only)' : 'Vehicle motion off'}
                  className="inline-flex size-11 items-center justify-center border-l border-line text-forest hover:bg-forest/10"
                >
                  {animate ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
                </button>
              </div>
            </Panel>
            {canEdit && !vertical && (
              <Panel position="bottom-right">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void route.autoArrange().then((r) => {
                      if (r.ok) {
                        setDrag(null)
                        void rf.fitView({ padding: FIT_PADDING, maxZoom: 1, duration: 400 })
                      } else onNotice(r.error)
                    })
                  }
                  title="Put every stop and group back in its automatic place. Your itinerary is not changed."
                  aria-label="Auto Arrange"
                  data-tour="auto-arrange"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-sm font-semibold text-forest shadow-card hover:bg-forest/10 disabled:opacity-60"
                >
                  <LayoutGrid className="size-4" aria-hidden="true" /> <span className="hidden min-[400px]:inline">Auto Arrange</span>
                </button>
              </Panel>
            )}
          </ReactFlow>
        </div>
      </div>
    </CanvasActionsContext.Provider>
  )
}

export function TravelCanvas(props: Props) {
  return (
    <ReactFlowProvider>
      <CanvasBody {...props} />
    </ReactFlowProvider>
  )
}
