import { memo } from 'react'
import { useViewport, type Node, type NodeProps } from '@xyflow/react'
import { useCanvasOrientation } from '@/lib/canvasOrientation'
import { splitDayLabel } from './journalScene'

export type DayMarkerData = {
  /** "DAY 02 · 16 DEC" */
  label: string
  /** Pixel ranges (relative to the node's top) where the line is drawn; a gap is left over a group header. */
  segments: { top: number; bottom: number }[]
}
export type DayMarkerFlowNode = Node<DayMarkerData, 'dayMarker'>

/**
 * A calendar-day divider, written into the journal by hand: a dashed ink line
 * with "Day 02 / 16 December". Purely visual, derived from dates (never from
 * where cards were dragged); not selectable, not draggable, and pointer events
 * pass through to the canvas.
 */
function DayMarkerView({ data }: NodeProps<DayMarkerFlowNode>) {
  const { zoom } = useViewport()
  const vertical = useCanvasOrientation() === 'vertical'
  // Stay legible when zoomed out to see the whole journey.
  const grow = Math.min(1.7, Math.max(1, 0.9 / zoom))
  const { day, date } = splitDayLabel(data.label)
  if (vertical) {
    // Top to bottom: a dashed line across the page, the day written just above it on the left.
    return (
      <div className="pointer-events-none relative size-full" role="separator" aria-label={date ? `${day}, ${date}` : day}>
        <span aria-hidden="true" className="absolute inset-x-0 top-0 border-t-[1.5px] border-dashed border-slate-deep/45" />
        <span
          aria-hidden="true"
          className="absolute bottom-0 left-0 flex origin-bottom-left items-baseline gap-1.5 whitespace-nowrap border-b-2 border-slate-deep/70 bg-paper/85 px-1.5 pb-0.5 leading-none"
          style={{ transform: `translateY(-2px) scale(${grow})` }}
        >
          <span className="hand text-[1.0625rem] text-slate-deep">{day}</span>
          {date && <span className="hand text-[0.8125rem] font-medium text-ink-muted">{date}</span>}
        </span>
      </div>
    )
  }
  return (
    <div className="pointer-events-none relative size-full" role="separator" aria-label={date ? `${day}, ${date}` : day}>
      {data.segments.map((s) => (
        <span
          key={s.top}
          aria-hidden="true"
          className="absolute left-0 border-l-[1.5px] border-dashed border-slate-deep/45"
          style={{ top: s.top, height: s.bottom - s.top }}
        />
      ))}
      <span
        aria-hidden="true"
        className="absolute left-0 top-0 flex origin-top-left flex-col whitespace-nowrap border-l-2 border-slate-deep/70 bg-paper/85 py-0.5 pl-1.5 pr-2 leading-none"
        style={{ transform: `scale(${grow})` }}
      >
        <span className="hand text-[1.0625rem] text-slate-deep">{day}</span>
        {date && <span className="hand text-[0.8125rem] font-medium text-ink-muted">{date}</span>}
      </span>
    </div>
  )
}

export const DayMarkerNode = memo(DayMarkerView)
