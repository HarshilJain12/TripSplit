import { memo } from 'react'
import type { Node, NodeProps } from '@xyflow/react'
import type { RouteSection } from '@/domain/route'
import { SECTION_LABEL } from '@/domain/transport'

export type RegionNodeData = { section: RouteSection; count: number }
export type RegionFlowNode = Node<RegionNodeData, 'region'>

const TINT: Record<RouteSection, { border: string; bg: string }> = {
  departure: { border: '#72968e', bg: 'rgba(114,150,142,0.07)' },
  exploration: { border: '#82976d', bg: 'rgba(130,151,109,0.07)' },
  return: { border: '#bc9870', bg: 'rgba(188,152,112,0.07)' },
}

/**
 * Background chapter region. Not a stop, not draggable, not selectable: its size
 * comes from the layout (content-driven), and pointer events pass through to the canvas.
 */
function RegionNodeView({ data }: NodeProps<RegionFlowNode>) {
  const tint = TINT[data.section]
  const label = SECTION_LABEL[data.section]
  return (
    <div
      className="size-full rounded-md border border-dashed"
      style={{ borderColor: tint.border, background: tint.bg }}
      role="group"
      aria-label={`${label.title} — ${data.count} ${data.count === 1 ? 'stop' : 'stops'}`}
    >
      <div className="px-4 pt-4">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-ink-muted">{label.chapter}</p>
        <p className="font-serif text-[1.375rem] font-semibold leading-tight text-forest">{label.title}</p>
      </div>
    </div>
  )
}

export const RegionNode = memo(RegionNodeView)
