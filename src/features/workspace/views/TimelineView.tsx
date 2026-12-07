import { Link } from 'react-router'
import { itinerary, type Leg, type Stop } from '@/domain/route'
import { modeLabel, SECTION_LABEL, stopTypeLabel } from '@/domain/transport'
import { formatZoned } from '@/domain/zonedTime'
import { ModeIcon, StopIcon } from '@/features/route/icons'
import { useRoute } from '@/features/route/routeContext'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { ViewFrame } from '@/features/workspace/views/ViewFrame'
import { formatDateRange, inclusiveDayCount } from '@/lib/format'

function timing(stop: Stop, tz: string): string | null {
  const parts = [
    stop.arrival_at ? `Arrive ${formatZoned(stop.arrival_at, tz)}` : null,
    stop.departure_at ? `Leave ${formatZoned(stop.departure_at, tz)}` : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

function LegRow({ leg, from, to, tz }: { leg: Leg; from: string; to: string; tz: string }) {
  const times = [leg.departure_at ? `Departs ${formatZoned(leg.departure_at, tz)}` : null, leg.arrival_at ? `Arrives ${formatZoned(leg.arrival_at, tz)}` : null]
    .filter(Boolean)
    .join(' · ')
  return (
    <li className="relative ml-1 flex gap-3 border-l-2 border-dashed border-line-strong py-3 pl-5">
      <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface text-forest">
        <ModeIcon mode={leg.mode} className="size-4" />
      </span>
      <div className="min-w-0 text-sm">
        <p className="font-medium text-ink">
          {leg.mode === 'unspecified' ? <span className="text-ink-muted">Travel mode not chosen yet</span> : modeLabel(leg.mode)}
          <span className="sr-only">
            {' '}
            from {from} to {to}
          </span>
        </p>
        {times && <p className="text-ink-muted">{times}</p>}
        {leg.notes && <p className="whitespace-pre-line text-ink-muted">{leg.notes}</p>}
      </div>
    </li>
  )
}

/**
 * Chronological reading of the SAME persisted route the canvas edits: the three
 * chapters, stops in itinerary order, and the connection (mode) between them.
 */
export default function TimelineView() {
  const { trip } = useTripWorkspace()
  const { model, canEdit } = useRoute()
  const days = inclusiveDayCount(trip.start_date, trip.end_date)
  const rows = itinerary(model!)

  return (
    <ViewFrame
      chapter="Day by day"
      title="Timeline"
      intro={`${formatDateRange(trip.start_date, trip.end_date)} · ${days} ${days === 1 ? 'day' : 'days'}. The itinerary in the order you’ll travel — the same route as the canvas.`}
    >
      {canEdit && (
        <p className="mb-5 text-sm text-ink-muted">
          To add, move or remove stops, or to choose how you travel, use the <Link to={`/trip/${trip.id}`} className="font-semibold text-forest underline">Canvas</Link>.
        </p>
      )}
      <ol className="flex flex-col">
        {rows.map(({ stop, legAfter, index }) => {
          const startsSection = index === 0 || rows[index - 1]!.stop.section !== stop.section
          const label = SECTION_LABEL[stop.section]
          const time = timing(stop, trip.timezone)
          return (
            <li key={stop.id} className="flex flex-col">
              {startsSection && (
                <div className={index === 0 ? 'mb-3' : 'mb-3 mt-8'}>
                  <p className="chapter text-sm">{label.chapter}</p>
                  <h3 className="text-2xl">{label.title}</h3>
                </div>
              )}
              <div className="flex items-start gap-3 rounded-md border border-line bg-surface px-3.5 py-3 shadow-card">
                <span
                  className={
                    'mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full ' +
                    (stop.anchor ? 'bg-terracotta/15 text-terracotta-deep' : 'bg-forest/10 text-forest')
                  }
                >
                  <StopIcon type={stop.node_type} subtype={stop.subtype} className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                    {stop.anchor ? { origin: 'Starting from', destination: 'Main destination', return: 'Returning to' }[stop.anchor] : stopTypeLabel(stop.node_type)}
                    {stop.status !== 'planned' && ` · ${stop.status}`}
                  </p>
                  <p className="break-words font-serif text-lg font-semibold leading-snug">{stop.name}</p>
                  {time ? <p className="text-sm text-forest">{time}</p> : <p className="text-sm text-ink-muted">No time set</p>}
                  {stop.notes && <p className="mt-1 whitespace-pre-line text-sm text-ink-muted">{stop.notes}</p>}
                </div>
              </div>
              {legAfter && (
                <ul>
                  <LegRow leg={legAfter} from={stop.name} to={model!.stopById.get(legAfter.to_stop_id)?.name ?? ''} tz={trip.timezone} />
                </ul>
              )}
            </li>
          )
        })}
      </ol>
    </ViewFrame>
  )
}
