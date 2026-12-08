import { memo } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { useCanvasOrientation } from '@/lib/canvasOrientation'
import { AlertTriangle, MoreHorizontal } from 'lucide-react'
import type { Stop, StopType } from '@/domain/route'
import { STATUS_LABEL } from '@/domain/timing'
import { stopTypeLabel, subtypeLabel } from '@/domain/transport'
import { useCanvasActions } from './canvasActions'
import { StopIcon } from './icons'
import { tiltFor } from './journalScene'
import { PeopleBadge } from './PeopleBadge'
import type { PeopleSummary } from './participants'
import type { SpendSummary } from '@/features/expenses/routeSpend'
import { SpendBadge } from '@/features/expenses/SpendBadge'

export type StopNodeData = {
  stop: Stop
  /** "16 Dec · 11 AM–3 PM", "16 Dec · Time TBD", "Unscheduled" … (trip timezone) */
  timeText: string
  /** "4h stay", "2 nights" — null when unknown. */
  durationText: string | null
  /** Non-blocking schedule warnings for this stop. */
  warnings: string[]
  /** Who takes part (null on a one-person trip). */
  people: PeopleSummary | null
  /** Actual spend / estimate (null = nothing recorded and no estimate: show nothing). */
  spend: SpendSummary | null
}
export type StopFlowNode = Node<StopNodeData, 'stop'>

const ANCHOR_LABEL = { origin: 'Start', destination: 'Main destination', return: 'Return' } as const

/**
 * Each category is a different piece of travel ephemera:
 *   transit        → a ticket / boarding pass (dusty blue, perforated stub)
 *   accommodation  → an ochre reservation slip with a luggage-tag hole
 *   activity       → a pinned memo note with a small framed sketch
 *   place          → a postcard
 */
const CATEGORY: Record<StopType, { paper: string; eyebrow: string; chip: string }> = {
  transit: { paper: 'ticket', eyebrow: 'text-slate-deep', chip: 'text-slate-deep' },
  accommodation: { paper: 'slip', eyebrow: 'text-mustard-deep', chip: 'bg-mustard/30 text-mustard-deep' },
  activity: { paper: 'memo', eyebrow: 'text-olive-deep', chip: 'mini-photo text-olive-deep' },
  location_group: { paper: 'place-card', eyebrow: 'text-terracotta-deep', chip: 'border border-dotted border-terracotta/70 bg-surface text-terracotta-deep' },
}

const STATUS_STAMP: Record<string, string> = {
  done: 'text-olive-deep',
  in_progress: 'text-mustard-deep',
  skipped: 'text-ink-muted',
}

const hidden = { opacity: 0, pointerEvents: 'none' as const, width: 1, height: 1, minWidth: 0, minHeight: 0 }

function StopNodeView({ data, selected }: NodeProps<StopFlowNode>) {
  const { stop, timeText, durationText, warnings, people, spend } = data
  const vertical = useCanvasOrientation() === 'vertical'
  const unscheduled = !stop.arrival_at && !stop.departure_at
  const second = [durationText, stop.schedule_tentative ? 'Tentative' : null].filter(Boolean).join(' · ')
  const { onSelectStop } = useCanvasActions()
  const type = stop.node_type
  const c = CATEGORY[type]
  const kind = subtypeLabel(type, stop.subtype) ?? stopTypeLabel(type)
  const eyebrow = stop.anchor ? `${ANCHOR_LABEL[stop.anchor]} · ${kind}` : kind
  const ticket = type === 'transit'
  // Only memo notes hang a little crooked; the node box itself (and its handles) never rotates.
  const tilt = type === 'activity' ? tiltFor(stop.id, 1.4) : 0

  return (
    <div className="relative size-full" data-stop-id={stop.id} data-category={type} data-tour="stop">
      <Handle type="target" position={vertical ? Position.Top : Position.Left} isConnectable={false} style={hidden} />
      <Handle type="source" position={vertical ? Position.Bottom : Position.Right} isConnectable={false} style={hidden} />
      <div
        className={
          `ephemera ${c.paper} absolute inset-0 flex flex-col rounded-sm py-2 ` +
          (ticket ? 'pl-2.5 pr-[40px] ' : type === 'accommodation' ? 'pl-6 pr-2 ' : 'pl-2.5 pr-2 ') +
          (selected ? 'outline-2 outline-offset-2 outline-forest' : '')
        }
        style={tilt ? { transform: `rotate(${tilt}deg)` } : undefined}
      >
        {/* Category details (decorative). */}
        {ticket && <span aria-hidden="true" className="ticket-perf" />}
        {/* Memo notes are nailed to the map at their top edge; tickets, slips and postcards just lie on it. */}
        {type === 'activity' && <span aria-hidden="true" className="nail left-1/2 top-[-4px] -translate-x-1/2" />}
        {type === 'accommodation' && <span aria-hidden="true" className="tag-hole" />}

        <div className="flex min-h-0 items-start gap-2">
          {!ticket && (
            <span aria-hidden="true" className={'mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-sm ' + c.chip}>
              <StopIcon type={type} subtype={stop.subtype} className="size-4" />
            </span>
          )}
          <div className={'min-w-0 flex-1 ' + (ticket ? '' : 'pr-5')}>
            <p className={'typewriter truncate text-[0.625rem] uppercase leading-tight ' + c.eyebrow}>{eyebrow}</p>
            <p className="line-clamp-2 break-words font-serif text-[0.875rem] font-semibold leading-tight text-ink" title={stop.name}>
              {stop.name}
            </p>
          </div>
        </div>
        {/* Footer: planned timing (trip timezone), spend, participants. */}
        <div className="mt-auto flex min-w-0 flex-col" data-slot="indicators" title={warnings.length ? warnings.join('\n') : timeText}>
          <p className="flex min-w-0 items-center gap-1 text-[0.6875rem] leading-snug">
            <span className={'min-w-0 flex-1 truncate ' + (unscheduled ? 'italic text-ink-muted/80' : 'font-semibold text-ink')}>{timeText}</span>
            {spend && <SpendBadge spend={spend} />}
          </p>
          {(second || warnings.length > 0 || people) && (
            <p className="flex min-w-0 items-center gap-1 text-[0.6875rem] leading-snug text-ink-muted">
              {warnings.length > 0 && (
                <AlertTriangle className="size-3 shrink-0 text-mustard-deep" aria-label={`${warnings.length} schedule warning${warnings.length === 1 ? '' : 's'}`} />
              )}
              <span className={'min-w-0 flex-1 truncate ' + (stop.schedule_tentative ? 'italic' : '')}>{second || (warnings.length ? 'Check the schedule' : '')}</span>
              {people && <PeopleBadge people={people} />}
            </p>
          )}
        </div>

        {/* Ticket stub: the vehicle/station mark, like a printed pass. */}
        {ticket && (
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-0 flex w-[34px] justify-center text-slate-deep/80">
            <StopIcon type={type} subtype={stop.subtype} className="size-5" />
          </span>
        )}
        {stop.status !== 'planned' && (
          <span className={'ink-stamp absolute -top-2.5 right-9 rotate-[-5deg] px-1 text-[0.5625rem] font-bold leading-tight ' + (STATUS_STAMP[stop.status] ?? 'text-ink')}>
            {STATUS_LABEL[stop.status]}
          </span>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onSelectStop(stop.id)
          }}
          aria-label={`Open details for ${stop.name}`}
          title="Details and actions"
          className={
            'nodrag absolute top-0 inline-flex size-8 items-center justify-center rounded-sm text-ink-muted hover:bg-forest/10 hover:text-forest ' +
            (ticket ? 'right-0.5' : 'right-0')
          }
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

export const StopNode = memo(StopNodeView)
