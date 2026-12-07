import { memo } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { AlertTriangle, MoreHorizontal } from 'lucide-react'
import type { Stop, StopType } from '@/domain/route'
import { STATUS_LABEL } from '@/domain/timing'
import { stopTypeLabel, subtypeLabel } from '@/domain/transport'
import { useCanvasActions } from './canvasActions'
import { StopIcon } from './icons'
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

/** Category accents: restrained colour + one small detail each (ticket stub, stay band, pin). */
const CATEGORY: Record<StopType, { bar: string; chip: string; eyebrow: string }> = {
  transit: { bar: 'border-l-slate', chip: 'bg-slate/15 text-slate-deep', eyebrow: 'text-slate-deep' },
  accommodation: { bar: 'border-l-mustard', chip: 'bg-mustard/25 text-mustard-deep', eyebrow: 'text-mustard-deep' },
  activity: { bar: 'border-l-forest', chip: 'bg-forest/10 text-forest', eyebrow: 'text-forest' },
  location_group: { bar: 'border-l-terracotta', chip: 'bg-terracotta/15 text-terracotta-deep', eyebrow: 'text-terracotta-deep' },
}

const hidden = { opacity: 0, pointerEvents: 'none' as const, width: 1, height: 1, minWidth: 0, minHeight: 0 }

function StopNodeView({ data, selected }: NodeProps<StopFlowNode>) {
  const { stop, timeText, durationText, warnings, people, spend } = data
  const unscheduled = !stop.arrival_at && !stop.departure_at
  const second = [durationText, stop.schedule_tentative ? 'Tentative' : null].filter(Boolean).join(' · ')
  const { onSelectStop } = useCanvasActions()
  const c = CATEGORY[stop.node_type]
  const kind = subtypeLabel(stop.node_type, stop.subtype) ?? stopTypeLabel(stop.node_type)
  const eyebrow = stop.anchor ? `${ANCHOR_LABEL[stop.anchor]} · ${kind}` : kind

  return (
    <div
      className={
        'relative flex size-full flex-col rounded-md border border-l-[3px] bg-surface py-2 pl-2.5 pr-2 ' +
        'shadow-[2px_3px_0_#ddd3bb] transition-shadow hover:shadow-[3px_4px_0_#c6b998] ' +
        c.bar +
        (selected ? ' border-forest ring-2 ring-forest/50' : ' border-line-strong')
      }
      data-stop-id={stop.id}
      data-category={stop.node_type}
    >
      <Handle type="target" position={Position.Left} isConnectable={false} style={hidden} />
      <Handle type="source" position={Position.Right} isConnectable={false} style={hidden} />

      {/* One small, category-specific journal detail. */}
      {stop.node_type === 'transit' && (
        <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 right-9 top-1.5 border-l border-dashed border-slate/50" />
      )}
      {stop.node_type === 'accommodation' && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1 rounded-tr-md bg-mustard/70" />
      )}
      {stop.node_type === 'activity' && (
        <span aria-hidden="true" className="pointer-events-none absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rounded-full border-2 border-surface bg-terracotta shadow-sm" />
      )}

      <div className="flex min-h-0 items-start gap-2">
        <span aria-hidden="true" className={'mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full ' + c.chip}>
          <StopIcon type={stop.node_type} subtype={stop.subtype} className="size-4" />
        </span>
        <div className="min-w-0 flex-1 pr-5">
          <p className={'truncate text-[0.625rem] font-semibold uppercase tracking-[0.08em] ' + c.eyebrow}>{eyebrow}</p>
          <p className="line-clamp-2 break-words text-[0.8125rem] font-bold leading-tight text-ink" title={stop.name}>
            {stop.name}
          </p>
        </div>
      </div>
      {/* Footer: planned timing (trip timezone), spend, participants. */}
      <div className="mt-auto flex min-w-0 flex-col pl-0.5" data-slot="indicators" title={warnings.length ? warnings.join('\n') : timeText}>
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
      {stop.status !== 'planned' && (
        <span
          className={
            'absolute -right-1.5 -top-2 rounded-sm px-1.5 text-[0.625rem] font-bold uppercase tracking-wide ' +
            (stop.status === 'done' ? 'bg-forest text-paper' : stop.status === 'in_progress' ? 'bg-mustard text-ink' : 'bg-line-strong text-ink')
          }
        >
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
        className="nodrag absolute right-0 top-0 inline-flex size-8 items-center justify-center rounded-md text-ink-muted hover:bg-forest/10 hover:text-forest"
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </button>
    </div>
  )
}

export const StopNode = memo(StopNodeView)
