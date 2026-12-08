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
import { V_LABEL_DROP } from '@/domain/layout'
import { useCanvasOrientation } from '@/lib/canvasOrientation'
import type { JourneyTiming } from '@/domain/timing'
import { modeLabel } from '@/domain/transport'
import { useCanvasActions } from './canvasActions'
import type { PeopleSummary } from './participants'
import type { SpendSummary } from '@/features/expenses/routeSpend'
import { SpendBadge } from '@/features/expenses/SpendBadge'
import { ModeIcon } from './icons'
import { VehicleArt, VehicleGlyphArt } from './journalArt'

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

/** Parchment: the gap between rails / road markings shows the page through. */
const PAPER = '#F5E2B8'
/** A selected route is re-inked in stamp red. */
const SELECTED = '#c4532b'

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
  const s = (col: string) => (selected ? SELECTED : col)
  switch (mode) {
    case 'car':
      return [
        { stroke: s('#5c5145'), width: 11, opacity: 0.92 },
        { stroke: '#fff3d1', width: 1.8, dash: '9 7' },
      ]
    case 'bus':
      return [
        { stroke: s('#2f6fa0'), width: 12, opacity: 0.92 },
        { stroke: '#f6c84c', width: 2, dash: '12 6' },
      ]
    case 'bike':
      return [
        { stroke: s('#c9502a'), width: 6, opacity: 0.85 },
        { stroke: '#fff3d1', width: 1.2, dash: '4 4' },
      ]
    case 'train':
      return [
        { stroke: s('#8b5a2b'), width: 14, dash: '2.5 6.5', opacity: 0.85 }, // sleepers
        { stroke: s('#3d2a1b'), width: 6.5 }, // rails…
        { stroke: PAPER, width: 3 }, // …with the gap between them
      ]
    case 'metro':
      return [
        { stroke: s('#e5aa32'), width: 8, cap: 'round' },
        { stroke: '#fbf3e0', width: 2.4, cap: 'round' },
      ]
    case 'flight':
      return [{ stroke: s('#245a80'), width: 2.6, dash: '10 7', cap: 'round' }]
    case 'walk':
      return [{ stroke: s('#4f8a22'), width: 4, dash: '0.1 8', cap: 'round' }]
    default:
      return [{ stroke: s('#8c7b62'), width: 2, dash: '6 5' }]
  }
}

/** Label edge tint per mode (the sketch itself carries the colour). */
const BADGE: Record<TransportMode, string> = {
  car: 'border-[#5c5145]',
  bus: 'border-[#2f6fa0]',
  bike: 'border-[#c9502a]',
  train: 'border-[#3d2a1b]',
  metro: 'border-[#e5aa32]',
  flight: 'border-slate-deep',
  walk: 'border-olive',
  unspecified: 'border-dashed border-line-strong',
}

/** A gentle arch for flights (quadratic curve), with its true midpoint for the controls. */
function flightPath(sx: number, sy: number, tx: number, ty: number, vertical = false): [string, number, number] {
  const dist = Math.hypot(tx - sx, ty - sy)
  // Left to right the flight arches upwards; top to bottom it bows out to the right.
  const cx = vertical ? Math.max(sx, tx) + Math.max(36, dist * 0.22) : (sx + tx) / 2
  const cy = vertical ? (sy + ty) / 2 : Math.min(sy, ty) - Math.max(36, dist * 0.22)
  return [`M ${sx},${sy} Q ${cx},${cy} ${tx},${ty}`, (sx + 2 * cx + tx) / 4, (sy + 2 * cy + ty) / 4]
}

function LegEdgeView({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected }: EdgeProps<LegFlowEdge>) {
  const { canEdit, busy, animate, onInsertAfter, onSelectLeg } = useCanvasActions()
  const { zoom } = useViewport()
  const vertical = useCanvasOrientation() === 'vertical'
  if (!data) return null
  // Keep the on-canvas buttons tappable when the canvas is zoomed out (they live inside the zoomed layer).
  const grow = Math.min(2, Math.max(1, 1 / zoom))
  const { leg, fromName, toName, timing, timingText, warnings, people, spend } = data
  // Passenger count only when it says something: an explicit list, or not everyone travels.
  const passengers = people && (people.selected || people.count < people.total) ? people : null
  const chip = timing.overnight || timing.duration || warnings.length > 0 || !!passengers || !!spend

  // Top to bottom, the vehicle, + and chip sit just below the card the connection leaves
  // (not half-way), so they stay clear of a day divider or the next chapter's title.
  const drop = vertical ? Math.min(V_LABEL_DROP, (targetY - sourceY) / 2) : 0
  const [path, labelX, labelY] =
    leg.mode === 'flight'
      ? flightPath(sourceX, sourceY, targetX, targetY, vertical)
      : vertical
        ? Math.abs(sourceX - targetX) < 2
          ? [getStraightPath({ sourceX, sourceY, targetX, targetY })[0], sourceX, sourceY + drop]
          : getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 18, centerY: sourceY + drop })
        : Math.abs(sourceY - targetY) < 2
          ? getStraightPath({ sourceX, sourceY, targetX, targetY })
          : getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 18 })

  const layers = layersFor(leg.mode, !!selected)
  const unspecified = leg.mode === 'unspecified'
  // Inside a group the gap between cards is narrow: there the prompt shrinks to its icon (same name and tooltip).
  const roomy = Math.hypot(targetX - sourceX, targetY - sourceY) > 140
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
            <VehicleGlyphArt mode={leg.mode} />
          </g>
        </g>
      )}
      <EdgeLabelRenderer>
        {/* Mode badge (the vehicle): opens this connection's details. */}
        <button
          type="button"
          data-tour="leg"
          onClick={() => onSelectLeg(leg.id)}
          aria-label={`Connection from ${fromName} to ${toName}: ${modeLabel(leg.mode)}. Open details`}
          title={unspecified ? 'Select transport' : modeLabel(leg.mode)}
          className="nodrag nopan group absolute flex min-h-11 min-w-11 items-center justify-center"
          style={{
            // The vehicle sits above the line left to right, and to its left top to bottom.
            transform: vertical
              ? `translate(-50%, -50%) translate(${labelX - 46 * grow}px, ${labelY}px) scale(${grow})`
              : `translate(-50%, -50%) translate(${labelX}px, ${labelY - 36 * grow}px) scale(${grow})`,
            pointerEvents: 'all',
            zIndex: 1100,
          }}
        >
          {unspecified && canEdit && roomy ? (
            <span className="vehicle-label hand flex items-center gap-1 rounded-sm border-dashed px-1.5 py-0.5 text-[0.875rem] leading-[0.9] text-ink-muted group-hover:border-forest group-hover:text-forest">
              <ModeIcon mode="unspecified" className="size-3.5 shrink-0" />
              <span className="flex flex-col text-left">
                <span>Select</span>
                <span>transport</span>
              </span>
            </span>
          ) : (
            <span
              className={
                'vehicle-label flex h-8 w-12 items-center justify-center rounded-sm border-[1.5px] group-hover:border-forest ' +
                BADGE[leg.mode] +
                (selected ? ' outline-2 outline-offset-1 outline-terracotta' : '')
              }
            >
              {unspecified ? <ModeIcon mode="unspecified" className="size-4 text-ink-muted" /> : <VehicleArt mode={leg.mode} />}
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
            style={{
              // Under the line left to right; to its right top to bottom.
              transform: vertical ? `translate(0, -50%) translate(${labelX + 18}px, ${labelY}px)` : `translate(-50%, 0) translate(${labelX}px, ${labelY + 16}px)`,
              pointerEvents: 'all',
              zIndex: 1100,
            }}
          >
            <span
              className={
                'vehicle-label flex items-center gap-1 whitespace-nowrap rounded-sm px-1.5 py-0.5 text-[0.6875rem] font-semibold ' +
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
            data-tour="insert-stop"
            onClick={() => onInsertAfter(leg.from_stop_id)}
            aria-label={`Insert a stop between ${fromName} and ${toName}`}
            title="Insert a stop here"
            className="nodrag nopan group absolute flex size-11 items-center justify-center disabled:opacity-50"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px) scale(${grow})`, pointerEvents: 'all', zIndex: 1100 }}
          >
            <span className="flex size-6 items-center justify-center rounded-full border border-forest/70 bg-[#fbf5e7] text-forest shadow-card group-hover:bg-forest group-hover:text-paper">
              <Plus className="size-4" aria-hidden="true" />
            </span>
          </button>
        )}
      </EdgeLabelRenderer>
    </>
  )
}

export const LegEdge = memo(LegEdgeView)
