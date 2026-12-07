import { Link } from 'react-router'
import { ChevronDown } from 'lucide-react'
import { groupTimeRange, type Leg, type RouteModel, type Stop } from '@/domain/route'
import { modeLabel, SECTION_LABEL, stopTypeLabel, subtypeLabel } from '@/domain/transport'
import { formatZoned, formatZonedDayRange } from '@/domain/zonedTime'
import { GroupIcon, ModeIcon, StopIcon } from '@/features/route/icons'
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

function LegRow({ leg, model, tz }: { leg: Leg; model: RouteModel; tz: string }) {
  const from = model.stopById.get(leg.from_stop_id)?.name ?? ''
  const to = model.stopById.get(leg.to_stop_id)?.name ?? ''
  const times = [leg.departure_at ? `Departs ${formatZoned(leg.departure_at, tz)}` : null, leg.arrival_at ? `Arrives ${formatZoned(leg.arrival_at, tz)}` : null]
    .filter(Boolean)
    .join(' · ')
  return (
    <div className="relative ml-1 flex gap-3 border-l-2 border-dashed border-line-strong py-3 pl-5">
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
    </div>
  )
}

function StopCard({ stop, tz }: { stop: Stop; tz: string }) {
  const time = timing(stop, tz)
  const kind = subtypeLabel(stop.node_type, stop.subtype) ?? stopTypeLabel(stop.node_type)
  return (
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
          {stop.anchor ? `${{ origin: 'Starting from', destination: 'Main destination', return: 'Returning to' }[stop.anchor]} · ${kind}` : kind}
          {stop.status !== 'planned' && ` · ${stop.status}`}
        </p>
        <p className="break-words font-serif text-lg font-semibold leading-snug">{stop.name}</p>
        {time ? <p className="text-sm text-forest">{time}</p> : <p className="text-sm text-ink-muted">No time set</p>}
        {stop.notes && <p className="mt-1 whitespace-pre-line text-sm text-ink-muted">{stop.notes}</p>}
      </div>
    </div>
  )
}

/**
 * Chronological reading of the SAME persisted route the canvas edits: the three
 * chapters, stops and location groups in itinerary order, and the connection
 * (mode) between them. A group is an expandable heading over its own stops.
 */
export default function TimelineView() {
  const { trip } = useTripWorkspace()
  const { model: m, canEdit } = useRoute()
  const model = m!
  const tz = trip.timezone
  const days = inclusiveDayCount(trip.start_date, trip.end_date)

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
        {model.items.map((item, index) => {
          const prev = model.items[index - 1]
          const startsSection = !prev || prev.section !== item.section
          const label = SECTION_LABEL[item.section]
          const heading = startsSection && (
            <div className={index === 0 ? 'mb-3' : 'mb-3 mt-8'}>
              <p className="chapter text-sm">{label.chapter}</p>
              <h3 className="text-2xl">{label.title}</h3>
            </div>
          )

          if (item.kind === 'stop') {
            const legAfter = model.legAfter.get(item.stop.id)
            return (
              <li key={item.stop.id} className="flex flex-col">
                {heading}
                <StopCard stop={item.stop} tz={tz} />
                {legAfter && <LegRow leg={legAfter} model={model} tz={tz} />}
              </li>
            )
          }

          const { group, stops } = item
          const last = stops[stops.length - 1]!
          const leaving = model.legAfter.get(last.id)
          const range = groupTimeRange(stops)
          return (
            <li key={group.id} className="flex flex-col">
              {heading}
              <details open className="group/tl rounded-lg border-2 border-dashed border-terracotta/45 bg-surface/50">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-3.5 py-2.5 [&::-webkit-details-marker]:hidden">
                  <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-sm border border-dotted border-terracotta/70 text-terracotta-deep">
                    <GroupIcon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-terracotta-deep">Location group</span>
                    <span className="block break-words font-serif text-xl font-semibold leading-snug">{group.name}</span>
                    <span className="block text-sm text-ink-muted">
                      {stops.length} {stops.length === 1 ? 'stop' : 'stops'}
                      {range ? ` · ${formatZonedDayRange(range.start, range.end, tz)}` : ''}
                    </span>
                  </span>
                  <ChevronDown className="size-5 shrink-0 text-ink-muted transition-transform group-open/tl:rotate-180" aria-hidden="true" />
                </summary>
                {group.notes && <p className="whitespace-pre-line px-3.5 pb-2 text-sm text-ink-muted">{group.notes}</p>}
                <ol className="flex flex-col px-3 pb-3">
                  {stops.map((s, i) => {
                    const inner = i < stops.length - 1 ? model.legAfter.get(s.id) : undefined
                    return (
                      <li key={s.id} className="flex flex-col">
                        <StopCard stop={s} tz={tz} />
                        {inner && <LegRow leg={inner} model={model} tz={tz} />}
                      </li>
                    )
                  })}
                </ol>
              </details>
              {/* The connection leaving the group is shown outside it. */}
              {leaving && <LegRow leg={leaving} model={model} tz={tz} />}
            </li>
          )
        })}
      </ol>
    </ViewFrame>
  )
}
