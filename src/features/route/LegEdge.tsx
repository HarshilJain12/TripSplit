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
import { AlertTriangle, Moon, Plus, Users } from 'lucide-react'
import type { Leg, TransportMode } from '@/domain/route'
import type { JourneyTiming } from '@/domain/timing'
import { modeLabel } from '@/domain/transport'
import { useCanvasActions } from './canvasActions'
import type { PeopleSummary } from './participants'
import type { SpendSummary } from '@/features/expenses/routeSpend'
import { SpendBadge } from '@/features/expenses/SpendBadge'
import { ModeIcon, VehicleGlyph } from './icons'

export type LegEdgeData = {
  leg: Leg
  fromName: string
  toName: string
  /** Derived journey facts (overnight, duration) — one leg however many midnights it crosses. */
  timing: JourneyTiming
  timingText: string | null
  /** Who travels on this journey (null on a one-person trip). */
  people: PeopleSummary | null
  warnings: string[]
  /** Actual spend / estimate on this journey (null = show nothing). */
  spend: SpendSummary | null
}
export type LegFlowEdge = Edge<LegEdgeData, 'leg'>

type Layer = { stroke: string; width: number; dash?: string; cap?: 'round' | 'butt'; opacity?: number }

const PAPER = '#F7F3E9'
const SELECTED = '#2f4d42'

/**
 * Mode-specific line styling built from a few stacked SVG strokes on ONE path,
 * so it follows any curve and costs almost nothing to render:
 *   road (car/bus/bike) = asphalt band + centre lane markings
 *   train               = sleepers + two rails (a wide rail stroke with a paper-coloured gap)
 *   metro               = coloured line with a light core, like a transit map
 *   flight              = arched dashed route
 *   walking             = dotted footpath
 *   unspecified         = thin neutral dashes + "choose" prompt
 */
function layersFor(mode: TransportMode, selected: boolean): Layer[] {
  const s = (c: string) => (selected ? SELECTED : c)
  switch (mode) {
    case 'car':
      return [
        { stroke: s('#8e918a'), width: 11 },
        { stroke: PAPER, width: 1.6, dash: '9 7' },
      ]
    case 'bus':
      return [
        { stroke: s('#6f8578'), width: 12 },
        { stroke: '#f0d48c', width: 1.8, dash: '12 6' },
      ]
    case 'bike':
      return [
        { stroke: s('#a2a79f'), width: 6 },
        { stroke: PAPER, width: 1, dash: '4 4' },
      ]
    case 'train':
      return [
        { stroke: s('#8b7b60'), width: 14, dash: '2.5 6.5', opacity: 0.85 }, // sleepers
        { stroke: s('#5b564a'), width: 6.5 }, // rails…
        { stroke: PAPER, width: 3 }, // …with the gap between them
      ]
    case 'metro':
      return [
        { stroke: s('#c49433'), width: 8, cap: 'round' },
        { stroke: '#fff6e0', width: 2.4, cap: 'round' },
      ]
    case 'flight':
      return [{ stroke: s('#5d7486'), width: 2.4, dash: '10 7', cap: 'round' }]
    case 'walk':
      return [{ stroke: s('#5f8458'), width: 3.6, dash: '0.1 8', cap: 'round' }]
    default:
      return [{ stroke: s('#a39e8c'), width: 2, dash: '6 5' }]
  }
}

/** Badge colours: the vehicle sits on a chip tinted like its track. */
const BADGE: Record<TransportMode, string> = {
  car: 'border-[#8e918a] text-ink',
  bus: 'border-[#6f8578] text-forest-deep',
  bike: 'border-[#a2a79f] text-ink',
  train: 'border-[#5b564a] text-ink',
  metro: 'border-[#c49433] text-mustard-deep',
  flight: 'border-slate text-slate-deep',
  walk: 'border-[#5f8458] text-forest',
  unspecified: 'border-dashed border-line-strong text-ink-muted',
}

/** A gentle arch for flights (quadratic curve), with its true midpoint for the controls. */
function flightPath(sx: number, sy: number, tx: number, ty: number): [string, number, number] {
  const dist = Math.hypot(tx - sx, ty - sy)
  const cx = (sx + tx) / 2
  const cy = Math.min(sy, ty) - Math.max(36, dist * 0.22)
  return [`M ${sx},${sy} Q ${cx},${cy} ${tx},${ty}`, (sx + 2 * cx + tx) / 4, (sy + 2 * cy + ty) / 4]
}

function LegEdgeView({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected }: EdgeProps<LegFlowEdge>) {
  const { canEdit, busy, animate, onInsertAfter, onSelectLeg } = useCanvasActions()
  const { zoom } = useViewport()
  if (!data) return null
  // Keep the on-canvas buttons tappable when the canvas is zoomed out (they live inside the zoomed layer).
  const grow = Math.min(2, Math.max(1, 1 / zoom))
  const { leg, fromName, toName, timing, timingText, warnings, people, spend } = data
  // Passenger count only when it says something: an explicit list, or not everyone travels.
  const passengers = people && (people.selected || people.count < people.total) ? people : null
  const chip = timing.overnight || timing.duration || warnings.length > 0 || !!passengers || !!spend

  const [path, labelX, labelY] =
    leg.mode === 'flight'
      ? flightPath(sourceX, sourceY, targetX, targetY)
      : Math.abs(sourceY - targetY) < 2
        ? getStraightPath({ sourceX, sourceY, targetX, targetY })
        : getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 18 })

  const layers = layersFor(leg.mode, !!selected)
  const unspecified = leg.mode === 'unspecified'
  const pathId = `ts-leg-${leg.id}`

  return (
    <>
      {layers.map((l, i) => (
        <BaseEdge
          key={i}
          id={i === 0 ? id : `${id}-l${i}`}
          path={path}
          interactionWidth={i === 0 ? 30 : 0}
          markerEnd={i === layers.length - 1 ? 'url(#ts-arrow)' : undefined}
          style={{
            stroke: l.stroke,
            strokeWidth: l.width,
            strokeDasharray: l.dash,
            strokeLinecap: l.cap ?? 'butt',
            strokeOpacity: l.opacity,
            fill: 'none',
          }}
        />
      ))}
      {/* Optional, restrained motion: only the SELECTED connection's vehicle travels, never all of them. */}
      {selected && animate && !unspecified && (
        <g aria-hidden="true" pointerEvents="none">
          <path id={pathId} d={path} fill="none" stroke="none" />
          <g>
            <animateMotion dur="4s" repeatCount="indefinite">
              <mpath href={`#${pathId}`} />
            </animateMotion>
            <circle r={11} fill="#fffdf7" stroke={SELECTED} strokeWidth={1.5} />
            <VehicleGlyph mode={leg.mode} color={SELECTED} />
          </g>
        </g>
      )}
      <EdgeLabelRenderer>
        {/* Mode badge (the vehicle): opens this connection's details. */}
        <button
          type="button"
          onClick={() => onSelectLeg(leg.id)}
          aria-label={`Connection from ${fromName} to ${toName}: ${modeLabel(leg.mode)}. Open details`}
          title={unspecified ? 'Choose how you travel' : modeLabel(leg.mode)}
          className="nodrag nopan group absolute flex min-h-11 min-w-11 items-center justify-center"
          style={{
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY - 36 * grow}px) scale(${grow})`,
            pointerEvents: 'all',
            zIndex: 1100,
          }}
        >
          {unspecified && canEdit ? (
            <span className="flex h-7 items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-line-strong bg-surface px-2 text-[0.6875rem] font-semibold text-ink-muted shadow-card group-hover:border-forest group-hover:text-forest">
              <ModeIcon mode="unspecified" className="size-3.5" /> Choose mode
            </span>
          ) : (
            <span
              className={
                'flex size-8 items-center justify-center rounded-full border-2 bg-surface shadow-card group-hover:border-forest ' +
                BADGE[leg.mode] +
                (selected ? ' ring-2 ring-forest/60' : '')
              }
            >
              <ModeIcon mode={leg.mode} className="size-4" />
            </span>
          )}
        </button>
        {/* Journey chip: overnight / duration / warning. Opens the connection like the badge. */}
        {chip && (
          <button
            type="button"
            onClick={() => onSelectLeg(leg.id)}
            title={[timingText, ...warnings, passengers?.label, spend?.label].filter(Boolean).join('\n')}
            aria-label={`Journey ${timingText ?? ''}${timing.overnight ? ', overnight' : ''}${warnings.length ? `, ${warnings.length} schedule warning${warnings.length === 1 ? '' : 's'}` : ''}${passengers ? `, ${passengers.label}` : ''}${spend ? `, ${spend.label}` : ''}. Open details`}
            className="nodrag nopan absolute flex min-h-8 items-center"
            style={{ transform: `translate(-50%, 0) translate(${labelX}px, ${labelY + 16}px)`, pointerEvents: 'all', zIndex: 1100 }}
          >
            <span
              className={
                'flex items-center gap-1 whitespace-nowrap rounded-sm border bg-surface px-1.5 py-0.5 text-[0.6875rem] font-semibold shadow-card ' +
                (warnings.length ? 'border-mustard text-mustard-deep' : 'border-line-strong text-slate-deep')
              }
            >
              {warnings.length > 0 && <AlertTriangle className="size-3" aria-hidden="true" />}
              {timing.overnight && <Moon className="size-3" aria-hidden="true" />}
              {timing.duration ?? (timing.overnight ? `+${timing.daysLater}d` : warnings.length ? 'Check' : null)}
              {passengers && (
                <span className={'flex items-center gap-0.5 text-forest-deep' + (timing.duration || timing.overnight || warnings.length ? ' border-l border-line-strong pl-1' : '')}>
                  <Users className="size-3" aria-hidden="true" />
                  {passengers.count}
                </span>
              )}
              {spend && (
                <SpendBadge
                  spend={spend}
                  className={timing.duration || timing.overnight || warnings.length || passengers ? 'border-l border-line-strong pl-1' : ''}
                />
              )}
            </span>
          </button>
        )}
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
