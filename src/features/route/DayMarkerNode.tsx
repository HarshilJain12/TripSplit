import { memo } from 'react'
import { useViewport, type Node, type NodeProps } from '@xyflow/react'

export type DayMarkerData = {
  /** "DAY 02 · 16 DEC" */
  label: string
  /** Pixel ranges (relative to the node's top) where the line is drawn; a gap is left over a group header. */
  segments: { top: number; bottom: number }[]
}
export type DayMarkerFlowNode = Node<DayMarkerData, 'dayMarker'>

/**
 * A calendar-day separator: a subtle vertical dashed line with a small flag.
 * Purely visual, derived from dates (never from where cards were dragged);
 * not selectable, not draggable, and pointer events pass through to the canvas.
 */
function DayMarkerView({ data }: NodeProps<DayMarkerFlowNode>) {
  const { zoom } = useViewport()
  // Stay legible when zoomed out to see the whole journey.
  const grow = Math.min(1.7, Math.max(1, 0.9 / zoom))
  return (
    <div className="pointer-events-none relative size-full" role="separator" aria-label={data.label.replace(' · ', ', ')}>
      {data.segments.map((s) => (
        <span
          key={s.top}
          aria-hidden="true"
          className="absolute left-0 border-l-[1.5px] border-dashed border-slate/55"
          style={{ top: s.top, height: s.bottom - s.top }}
        />
      ))}
      <span
        className="absolute left-0 top-0 origin-top-left whitespace-nowrap rounded-r-sm border-l-2 border-slate-deep bg-paper/95 py-0.5 pl-1.5 pr-2 text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-slate-deep"
        style={{ transform: `scale(${grow})` }}
      >
        {data.label}
      </span>
    </div>
  )
}

export const DayMarkerNode = memo(DayMarkerView)
