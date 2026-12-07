import { memo } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import type { Stop } from '@/domain/route'
import { stopTypeLabel } from '@/domain/transport'
import { StopIcon } from './icons'

export type StopNodeData = { stop: Stop; timeText: string | null }
export type StopFlowNode = Node<StopNodeData, 'stop'>

const ANCHOR_LABEL = { origin: 'Origin', destination: 'Destination', return: 'Return' } as const

const hidden = { opacity: 0, pointerEvents: 'none' as const, width: 1, height: 1, minWidth: 0, minHeight: 0 }

function StopNodeView({ data, selected }: NodeProps<StopFlowNode>) {
  const { stop, timeText } = data
  const eyebrow = stop.anchor ? ANCHOR_LABEL[stop.anchor] : stopTypeLabel(stop.node_type)
  return (
    <div
      className={
        'relative flex size-full flex-col justify-center rounded-md border bg-surface px-3 py-2 ' +
        'shadow-[3px_3px_0_#d8d0bd] transition-shadow hover:shadow-[4px_4px_0_#c8bfa6] ' +
        (selected ? 'border-2 border-forest' : 'border-line-strong')
      }
      data-stop-id={stop.id}
    >
      <Handle type="target" position={Position.Left} isConnectable={false} style={hidden} />
      <Handle type="source" position={Position.Right} isConnectable={false} style={hidden} />
      <div className="flex items-start gap-2">
        <span
          aria-hidden="true"
          className={
            'mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full ' +
            (stop.anchor ? 'bg-terracotta/15 text-terracotta-deep' : 'bg-forest/10 text-forest')
          }
        >
          <StopIcon type={stop.node_type} subtype={stop.subtype} className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="line-clamp-2 break-words text-[0.8125rem] font-bold leading-tight text-ink">{stop.name}</p>
          <p className="mt-0.5 truncate text-[0.6875rem] text-ink-muted">{eyebrow}</p>
        </div>
      </div>
      {timeText && <p className="mt-1 truncate text-[0.6875rem] font-medium text-forest">{timeText}</p>}
      {stop.status !== 'planned' && (
        <span className="absolute -right-1.5 -top-2 rounded-sm bg-mustard px-1.5 text-[0.625rem] font-bold uppercase tracking-wide text-ink">
          {stop.status}
        </span>
      )}
    </div>
  )
}

export const StopNode = memo(StopNodeView)
