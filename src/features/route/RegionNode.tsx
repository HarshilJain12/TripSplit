import { memo } from 'react'
import type { Node, NodeProps } from '@xyflow/react'
import type { RouteSection } from '@/domain/route'
import { SECTION_LABEL } from '@/domain/transport'
import { roman } from './journalScene'

export type RegionNodeData = { section: RouteSection; count: number }
export type RegionFlowNode = Node<RegionNodeData, 'region'>

/** Each chapter gets its own faded ink so the journey doesn't read as one brown band. */
const CHAPTER: Record<RouteSection, { n: number; line: string; ink: string; wash: string; note: string }> = {
  departure: { n: 1, line: 'rgb(44 90 124 / 0.5)', ink: '#2c5a7c', wash: 'rgb(79 132 171 / 0.07)', note: 'The journey begins.' },
  exploration: { n: 2, line: 'rgb(75 99 36 / 0.5)', ink: '#4b6324', wash: 'rgb(64 140 112 / 0.065)', note: 'Collecting moments.' },
  return: { n: 3, line: 'rgb(147 57 27 / 0.45)', ink: '#93391b', wash: 'rgb(200 90 60 / 0.06)', note: 'The road back home.' },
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
      data-tour="region"
      style={{ borderColor: c.line, background: c.wash }}
      role="group"
      aria-label={`Chapter ${c.n}, ${label.title} — ${data.count} ${data.count === 1 ? 'stop' : 'stops'}`}
    >
      {/* The chapter title is written just above its page, so day dividers inside never cover it. */}
      <div className="absolute bottom-full left-1 flex items-end gap-3 whitespace-nowrap pb-2" aria-hidden="true" data-tour-part>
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
