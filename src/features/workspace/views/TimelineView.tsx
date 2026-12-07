import { journeySections } from '@/features/trips/display'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { ViewFrame } from '@/features/workspace/views/ViewFrame'
import { formatDateRange, inclusiveDayCount } from '@/lib/format'

/**
 * Placeholder for the chronological, phone-friendly itinerary. It lists the
 * three chapters from the trip row only — real entries arrive with the route data.
 */
export default function TimelineView() {
  const { trip } = useTripWorkspace()
  const days = inclusiveDayCount(trip.start_date, trip.end_date)
  const sections = journeySections(trip)

  return (
    <ViewFrame
      chapter="Day by day"
      title="Timeline"
      intro={`${formatDateRange(trip.start_date, trip.end_date)} · ${days} ${days === 1 ? 'day' : 'days'}. The shared itinerary will read top to bottom here, in the order you’ll travel.`}
    >
      <ol className="relative flex flex-col gap-6 border-l-2 border-dashed border-line-strong pl-6">
        {sections.map((s) => (
          <li key={s.key} className="relative">
            <span aria-hidden="true" className="absolute -left-[1.95rem] top-1.5 size-3 rounded-full border-2 border-terracotta bg-paper" />
            <p className="chapter text-sm">{s.chapter}</p>
            <h3 className="text-xl">{s.title}</h3>
            <p className="text-ink-muted">{s.from === s.to ? s.from : `${s.from} → ${s.to}`}</p>
            <p className="mt-2 rounded-md border border-dashed border-line-strong bg-surface px-4 py-3 text-sm text-ink-muted">
              Nothing planned here yet. Stops, travel legs and activities will be added in the next update.
            </p>
          </li>
        ))}
      </ol>
    </ViewFrame>
  )
}
