import { memo } from 'react'
import type { Node, NodeProps } from '@xyflow/react'
import type { RouteSection } from '@/domain/route'
import { SECTION_LABEL } from '@/domain/transport'
import { NODE_W, V_PAD_X } from '@/domain/layout'
import { useCanvasOrientation } from '@/lib/canvasOrientation'
import { roman } from './journalScene'

export type RegionNodeData = { section: RouteSection; count: number }
export type RegionFlowNode = Node<RegionNodeData, 'region'>

/** Each chapter gets its own faded ink so the journey doesn't read as one brown band. */
const CHAPTER: Record<RouteSection, { n: number; line: string; ink: string; wash: string; note: string }> = {
  departure: { n: 1, line: 'rgb(44 90 124 / 0.6)', ink: '#2c5a7c', wash: 'rgb(63 135 189 / 0.11)', note: 'The journey begins.' },
  exploration: { n: 2, line: 'rgb(75 99 36 / 0.6)', ink: '#4b6324', wash: 'rgb(98 146 47 / 0.1)', note: 'Collecting moments.' },
  return: { n: 3, line: 'rgb(147 57 27 / 0.55)', ink: '#93391b', wash: 'rgb(196 83 43 / 0.09)', note: 'The road back home.' },
}

/**
 * Background chapter of the journal. Not a stop, not draggable, not selectable:
 * its size comes from the layout (content-driven), and pointer events pass
 * through to the canvas.
 */
function RegionNodeView({ data }: NodeProps<RegionFlowNode>) {
  const c = CHAPTER[data.section]
  const label = SECTION_LABEL[data.section]
  const vertical = useCanvasOrientation() === 'vertical'
  return (
    <div
      className="relative size-full rounded-sm border border-dashed"
      data-tour="region"
      style={{ borderColor: c.line, background: c.wash }}
      role="group"
      aria-label={`Chapter ${c.n}, ${label.title} — ${data.count} ${data.count === 1 ? 'stop' : 'stops'}`}
    >
      {/* The chapter title is written just above its page, so day dividers inside never cover it.
          Top to bottom it is stacked to the right of the route line, which runs down the page. */}
      <div
        className={'absolute bottom-full whitespace-nowrap pb-2 ' + (vertical ? 'flex flex-col gap-1' : 'left-1 flex items-end gap-3')}
        style={vertical ? { left: V_PAD_X + NODE_W / 2 + 22 } : undefined}
        aria-hidden="true"
        data-tour-part
      >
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
