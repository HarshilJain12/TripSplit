import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  type EdgeTypes,
  type NodeTypes,
  type OnNodesChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { LayoutGrid, Maximize, Minus, Plus } from 'lucide-react'
import { boundsOf, computeLayout, NODE_H, NODE_W, offsetFor, type Point } from '@/domain/layout'
import type { RouteSection } from '@/domain/route'
import { SECTION_LABEL } from '@/domain/transport'
import { formatZoned } from '@/domain/zonedTime'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { CanvasActionsContext, type CanvasActions } from './canvasActions'
import { LegEdge, type LegFlowEdge } from './LegEdge'
import { RegionNode, type RegionFlowNode } from './RegionNode'
import { useRoute } from './routeContext'
import { StopNode, type StopFlowNode } from './StopNode'

const nodeTypes: NodeTypes = { stop: StopNode, region: RegionNode }
const edgeTypes: EdgeTypes = { leg: LegEdge }

export type Selection = { kind: 'stop' | 'leg'; id: string } | null

type Props = {
  selection: Selection
  onSelect: (selection: Selection) => void
  onInsertAfter: (stopId: string) => void
  onAddStop: () => void
  onNotice: (message: string) => void
  /** Pan/zoom to this stop once it exists in the layout (e.g. right after adding it). */
  focus: { stopId: string; nonce: number } | null
}

function CanvasBody({ selection, onSelect, onInsertAfter, onAddStop, onNotice, focus }: Props) {
  const route = useRoute()
  const { trip } = useTripWorkspace()
  const rf = useReactFlow()
  const { zoom } = useViewport()
  const snapshot = route.snapshot!
  const model = route.model!
  const { canEdit, busy } = route

  const layout = useMemo(() => computeLayout(model.stops, snapshot.layout), [model, snapshot.layout])

  // While dragging, the node's live position is held here — locally only, no writes.
  // It is tied to the snapshot it started from, so it vanishes as soon as the saved layout arrives.
  const [drag, setDrag] = useState<{ snapshot: typeof snapshot; map: Record<string, Point> } | null>(null)
  const overrides = drag && drag.snapshot === snapshot ? drag.map : null

  const nodes = useMemo(() => {
    const regionNodes: RegionFlowNode[] = layout.regions.map((r) => ({
      id: `region-${r.section}`,
      type: 'region',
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
    const stopNodes: StopFlowNode[] = model.stops.map((stop) => ({
      id: stop.id,
      type: 'stop',
      position: overrides?.[stop.id] ?? layout.positions.get(stop.id)!,
      width: NODE_W,
      height: NODE_H,
      data: {
        stop,
        timeText: stop.arrival_at
          ? formatZoned(stop.arrival_at, trip.timezone)
          : stop.departure_at
            ? `Leave ${formatZoned(stop.departure_at, trip.timezone)}`
            : null,
      },
      draggable: canEdit && !busy,
      selected: selection?.kind === 'stop' && selection.id === stop.id,
      connectable: false,
      deletable: false,
      zIndex: 1,
      ariaLabel: `${stop.name}. Press Enter for details.`,
    }))
    return [...regionNodes, ...stopNodes]
  }, [layout, model, overrides, selection, canEdit, busy, trip.timezone])

  const edges = useMemo<LegFlowEdge[]>(
    () =>
      model.stops.flatMap((stop) => {
        const leg = model.legAfter.get(stop.id)
        const to = leg && model.stopById.get(leg.to_stop_id)
        if (!leg || !to) return []
        return [
          {
            id: leg.id,
            type: 'leg' as const,
            source: stop.id,
            target: to.id,
            data: { leg, fromName: stop.name, toName: to.name },
            selected: selection?.kind === 'leg' && selection.id === leg.id,
            focusable: true,
            deletable: false,
            zIndex: 0,
          },
        ]
      }),
    [model, selection],
  )

  const onNodesChange = useCallback<OnNodesChange<StopFlowNode | RegionFlowNode>>(
    (changes) => {
      for (const c of changes.getByType('position')) {
        if (c.dragging && c.position) {
          const position = c.position
          setDrag((prev) => ({
            snapshot,
            map: { ...(prev && prev.snapshot === snapshot ? prev.map : {}), [c.id]: position },
          }))
        }
      }
    },
    [snapshot],
  )

  // One write, at the END of the gesture. Position only — never order, time or eligibility.
  const onNodeDragStop = useCallback(
    (_: unknown, node: { id: string; type?: string | undefined; position: Point }) => {
      if (node.type !== 'stop') return
      const slot = layout.slots.get(node.id)
      if (!slot) return
      const next = offsetFor(slot, node.position)
      const saved = snapshot.layout.find((l) => l.stop_id === node.id)
      if (next.dx === (saved?.dx ?? 0) && next.dy === (saved?.dy ?? 0)) {
        setDrag(null)
        return
      }
      void route.savePositions([{ stop_id: node.id, ...next }]).then((r) => {
        if (!r.ok) {
          setDrag(null) // snap back to what the database has
          onNotice(r.error)
        }
      })
    },
    [layout, snapshot.layout, route, onNotice],
  )

  // Bring a freshly added stop into view.
  const handledFocus = useRef(0)
  useEffect(() => {
    if (!focus || handledFocus.current === focus.nonce) return
    const p = layout.positions.get(focus.stopId)
    if (!p) return
    handledFocus.current = focus.nonce
    void rf.setCenter(p.x + NODE_W / 2, p.y + NODE_H / 2, { zoom: Math.max(rf.getZoom(), 0.8), duration: 400 })
  }, [focus, layout, rf])

  const jumpTo = (section: RouteSection) => {
    const r = layout.regions.find((x) => x.section === section)
    if (r) void rf.fitBounds(boundsOf([r])!, { padding: 0.12, duration: 400 })
  }

  const actions = useMemo<CanvasActions>(
    () => ({
      canEdit,
      busy,
      onInsertAfter,
      onSelectLeg: (id) => onSelect({ kind: 'leg', id }),
    }),
    [canEdit, busy, onInsertAfter, onSelect],
  )

  return (
    <CanvasActionsContext.Provider value={actions}>
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-paper px-3 py-1.5">
          {canEdit && (
            <button
              type="button"
              onClick={onAddStop}
              disabled={busy}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-forest px-3 text-sm font-semibold text-paper hover:bg-forest-deep disabled:opacity-60"
            >
              <Plus className="size-4" aria-hidden="true" /> Add stop
            </button>
          )}
          <nav aria-label="Jump to a chapter" className="flex flex-wrap items-center gap-1">
            <span className="mr-1 hidden text-xs font-semibold uppercase tracking-wider text-ink-muted sm:inline">Jump to</span>
            {(['departure', 'exploration', 'return'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => jumpTo(s)}
                className="inline-flex min-h-11 items-center rounded-md px-2.5 text-sm font-semibold text-forest hover:bg-forest/10"
              >
                {SECTION_LABEL[s].title}
              </button>
            ))}
          </nav>
        </div>

        <div className="min-h-0 flex-1">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onNodeDragStop={onNodeDragStop}
            onNodeClick={(_, node) => {
              if (node.type === 'stop') onSelect({ kind: 'stop', id: node.id })
            }}
            onEdgeClick={(_, edge) => onSelect({ kind: 'leg', id: edge.id })}
            onPaneClick={() => onSelect(null)}
            fitView
            fitViewOptions={{ padding: 0.12, maxZoom: 1, minZoom: 0.55 }}
            minZoom={0.2}
            maxZoom={1.75}
            nodesConnectable={false}
            edgesReconnectable={false}
            deleteKeyCode={null}
            selectionKeyCode={null}
            multiSelectionKeyCode={null}
            zoomOnDoubleClick={false}
            aria-label="Trip canvas. Drag to pan, pinch or scroll to zoom."
            className="bg-paper"
          >
            <Background variant={BackgroundVariant.Dots} gap={14} size={1.1} color="#b4ad99" />
            <MiniMap
              pannable
              zoomable
              position="bottom-right"
              style={{ width: 150, height: 90, marginBottom: 60 }}
              className="!hidden lg:!block"
              nodeColor={(n) => (n.type === 'region' ? 'transparent' : '#3E6255')}
              nodeStrokeWidth={0}
              maskColor="rgba(247,243,233,0.7)"
              ariaLabel="Overview of the whole journey"
            />
            <Panel position="bottom-left">
              <div role="group" aria-label="Zoom" className="flex items-center rounded-md border border-line-strong bg-surface shadow-card">
                <button
                  type="button"
                  onClick={() => void rf.zoomOut({ duration: 200 })}
                  aria-label="Zoom out"
                  className="inline-flex size-11 items-center justify-center text-forest hover:bg-forest/10"
                >
                  <Minus className="size-4" aria-hidden="true" />
                </button>
                <span className="w-12 text-center text-sm font-semibold tabular-nums text-forest" aria-live="polite">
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
                  onClick={() => void rf.fitView({ padding: 0.12, maxZoom: 1, duration: 400 })}
                  aria-label="Fit the whole journey"
                  title="Fit the whole journey"
                  className="inline-flex size-11 items-center justify-center border-l border-line text-forest hover:bg-forest/10"
                >
                  <Maximize className="size-4" aria-hidden="true" />
                </button>
              </div>
            </Panel>
            {canEdit && (
              <Panel position="bottom-right">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void route.autoArrange().then((r) => {
                      if (r.ok) {
                        setDrag(null)
                        void rf.fitView({ padding: 0.12, maxZoom: 1, duration: 400 })
                      } else onNotice(r.error)
                    })
                  }
                  title="Put every stop back in its automatic place. Your itinerary is not changed."
                  aria-label="Auto Arrange"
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

