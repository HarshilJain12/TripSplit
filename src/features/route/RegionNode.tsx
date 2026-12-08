import { memo } from 'react'
import type { Node, NodeProps } from '@xyflow/react'
import type { RouteSection } from '@/domain/route'
import { SECTION_LABEL } from '@/domain/transport'
import { roman } from './journalScene'

export type RegionNodeData = { section: RouteSection; count: number }
export type RegionFlowNode = Node<RegionNodeData, 'region'>

/** Each chapter gets its own faded ink so the journey doesn't read as one brown band. */
const CHAPTER: Record<RouteSection, { n: number; line: string; ink: string; wash: string; note: string }> = {
  departure: { n: 1, line: 'rgb(69 89 106 / 0.38)', ink: '#3f5568', wash: 'rgb(109 130 149 / 0.045)', note: 'The journey begins.' },
  exploration: { n: 2, line: 'rgb(109 118 87 / 0.42)', ink: '#4f5740', wash: 'rgb(109 118 87 / 0.045)', note: 'Collecting moments.' },
  return: { n: 3, line: 'rgb(164 92 67 / 0.38)', ink: '#8a4631', wash: 'rgb(164 92 67 / 0.04)', note: 'The road back home.' },
}

/**
 * Background chapter of the journal. Not a stop, not draggable, not selectable:
 * its size comes from the layout (content-driven), and pointer events pass
 * through to the canvas.
 */
function RegionNodeView({ data }: NodeProps<RegionFlowNode>) {
  const c = CHAPTER[data.section]
  const label = SECTION_LABEL[data.section]
  return (
    <div
      className="relative size-full rounded-sm border border-dashed"
      style={{ borderColor: c.line, background: c.wash }}
      role="group"
      aria-label={`Chapter ${c.n}, ${label.title} — ${data.count} ${data.count === 1 ? 'stop' : 'stops'}`}
    >
      {/* The chapter title is written just above its page, so day dividers inside never cover it. */}
      <div className="absolute bottom-full left-1 flex items-end gap-3 whitespace-nowrap pb-2" aria-hidden="true">
        <div>
          <p className="chapter text-[0.8125rem] leading-none" style={{ color: c.ink }}>
            Chapter {roman(c.n)}
          </p>
          <p className="font-serif text-[2rem] font-semibold leading-none text-ink">{label.title}</p>
        </div>
        <p className="hand pb-0.5 text-[1.375rem] leading-none" style={{ color: c.ink }}>
          {c.note}
        </p>
      </div>
    </div>
  )
}

export const RegionNode = memo(RegionNodeView)
