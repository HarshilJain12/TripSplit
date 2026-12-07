import { memo } from 'react'
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  getStraightPath,
  useViewport,
  type Edge,
  type EdgeProps,
} from '@xyflow/react'
import { Plus } from 'lucide-react'
import type { Leg, TransportMode } from '@/domain/route'
import { modeLabel } from '@/domain/transport'
import { useCanvasActions } from './canvasActions'
import { ModeIcon } from './icons'

export type LegEdgeData = { leg: Leg; fromName: string; toName: string }
export type LegFlowEdge = Edge<LegEdgeData, 'leg'>

type Layer = { stroke: string; width: number; dash?: string; cap?: 'round' | 'butt' }

/** Lightweight, mode-specific line styling. Plain SVG strokes only — no images or animation. */
function layersFor(mode: TransportMode, selected: boolean): Layer[] {
  const sel = selected ? '#3E6255' : null
  switch (mode) {
    case 'car':
      return [
        { stroke: sel ?? '#6f7c77', width: 6 },
        { stroke: '#F7F3E9', width: 1.4, dash: '7 6' },
      ]
    case 'bus':
      return [
        { stroke: sel ?? '#4f7a6b', width: 6 },
        { stroke: '#F7F3E9', width: 1.4, dash: '3 5' },
      ]
    case 'train':
      return [
        { stroke: sel ?? '#8a8372', width: 10, dash: '2 7' }, // sleepers
        { stroke: sel ?? '#6f6a5c', width: 3 }, // rails
      ]
    case 'metro':
      return [
        { stroke: sel ?? '#c79a3d', width: 10, dash: '2 7' },
        { stroke: sel ?? '#a47e2b', width: 3 },
      ]
    case 'flight':
      return [{ stroke: sel ?? '#B96F50', width: 2.2, dash: '9 7', cap: 'round' }]
    case 'walk':
      return [{ stroke: sel ?? '#7a8a6a', width: 3.4, dash: '0.1 8', cap: 'round' }]
    case 'bike':
      return [
        { stroke: sel ?? '#7c8b85', width: 3 },
        { stroke: '#F7F3E9', width: 1, dash: '10 4 2 4' },
      ]
    default:
      return [{ stroke: sel ?? '#9d998a', width: 2, dash: '6 5' }]
  }
}

function LegEdgeView({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected }: EdgeProps<LegFlowEdge>) {
  const { canEdit, busy, onInsertAfter, onSelectLeg } = useCanvasActions()
  const { zoom } = useViewport()
  if (!data) return null
  // Keep the on-canvas buttons tappable when the canvas is zoomed out (they live inside the zoomed layer).
  const grow = Math.min(2, Math.max(1, 1 / zoom))
  const { leg, fromName, toName } = data

  const flat = Math.abs(sourceY - targetY) < 2
  const [path, labelX, labelY] = flat
    ? getStraightPath({ sourceX, sourceY, targetX, targetY })
    : getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 14 })

  const layers = layersFor(leg.mode, !!selected)
  const unspecified = leg.mode === 'unspecified'

  return (
    <>
      {layers.map((l, i) => (
        <BaseEdge
          key={i}
          id={i === 0 ? id : `${id}-l${i}`}
          path={path}
          interactionWidth={i === 0 ? 28 : 0}
          style={{ stroke: l.stroke, strokeWidth: l.width, strokeDasharray: l.dash, strokeLinecap: l.cap ?? 'butt', fill: 'none' }}
        />
      ))}
      <EdgeLabelRenderer>
        {/* Mode badge: opens this connection's details (mode, notes, times). */}
        <button
          type="button"
          onClick={() => onSelectLeg(leg.id)}
          aria-label={`Connection from ${fromName} to ${toName}: ${modeLabel(leg.mode)}. Open details`}
          title={unspecified ? 'Choose how you travel' : modeLabel(leg.mode)}
          className="nodrag nopan group absolute flex size-11 items-center justify-center"
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY - 34 * grow}px) scale(${grow})`, pointerEvents: 'all', zIndex: 1100 }}
        >
          <span
            className={
              'flex size-7 items-center justify-center rounded-full border bg-surface shadow-card group-hover:border-forest ' +
              (unspecified ? 'border-dashed border-line-strong text-ink-muted' : 'border-forest/60 text-forest') +
              (selected ? ' ring-2 ring-forest/60' : '')
            }
          >
            <ModeIcon mode={leg.mode} className="size-4" />
          </span>
        </button>
        {/* Plus: insert a stop between the two stops this connection joins. */}
        {canEdit && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onInsertAfter(leg.from_stop_id)}
            aria-label={`Insert a stop between ${fromName} and ${toName}`}
            title="Insert a stop here"
            className="nodrag nopan group absolute flex size-11 items-center justify-center disabled:opacity-50"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px) scale(${grow})`, pointerEvents: 'all', zIndex: 1100 }}
          >
            <span className="flex size-6 items-center justify-center rounded-full border border-forest/70 bg-surface text-forest shadow-card group-hover:bg-forest group-hover:text-paper">
              <Plus className="size-4" aria-hidden="true" />
            </span>
          </button>
        )}
      </EdgeLabelRenderer>
    </>
  )
}

export const LegEdge = memo(LegEdgeView)
