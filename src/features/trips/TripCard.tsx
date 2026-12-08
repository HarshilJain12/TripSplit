import { Link } from 'react-router'
import { ArrowRight, CalendarDays, Users } from 'lucide-react'
import { returnDestination, STATUS_LABEL } from '@/features/trips/display'
import { SceneArt } from '@/features/route/journalArt'
import { inferScene, tiltFor } from '@/features/route/journalScene'
import { formatDateRange } from '@/lib/format'
import type { TripListItem } from '@/services/trips'
import { TicketLabel } from '@/ui/TicketLabel'

/**
 * A trip as a pinned postcard: a generic scene print (chosen from the
 * destination's name only — never a real landmark), the real trip facts, and
 * one clear action. Only the inner card tilts; the link target stays square.
 */
export function TripCard({ trip }: { trip: TripListItem }) {
  const back = returnDestination(trip)
  const returnsElsewhere = back !== trip.origin_label
  const tilt = tiltFor(trip.id, 0.8)

  return (
    <article className="group relative h-full">
      <div
        className="polaroid relative flex h-full flex-col rounded-[2px] p-3 transition-shadow focus-within:shadow-pop hover:shadow-pop sm:flex-row sm:gap-4"
        style={{ transform: `rotate(${tilt}deg)` }}
      >
        <span className="nail nail-lg left-1/2 top-[-4px] -translate-x-1/2" aria-hidden="true" />
        <div className="polaroid-photo h-28 shrink-0 sm:h-auto sm:w-40">
          <SceneArt scene={inferScene(trip.destination_label, [])} className="size-full" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col pt-3 sm:pt-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TicketLabel>{STATUS_LABEL[trip.status]}</TicketLabel>
            <span className="typewriter text-[0.6875rem] uppercase text-ink-muted">{trip.myRole === 'admin' ? 'Admin' : 'Member'}</span>
          </div>

          <h3 className="mt-2 break-words text-2xl">{trip.name}</h3>
          <p className="hand mt-0.5 break-words text-[1.25rem] font-medium leading-tight text-ink">
            {trip.origin_label} <span aria-label="to">→</span> {trip.destination_label}
            {returnsElsewhere && <span className="text-ink-muted"> → {back}</span>}
          </p>

          <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 border-t border-dashed border-line-strong pt-2 text-sm text-ink-muted">
            <div className="flex items-center gap-1.5">
              <dt className="sr-only">Dates</dt>
              <CalendarDays className="size-4 text-terracotta" aria-hidden="true" />
              <dd>{formatDateRange(trip.start_date, trip.end_date)}</dd>
            </div>
            <div className="flex items-center gap-1.5">
              <dt className="sr-only">Members</dt>
              <Users className="size-4 text-terracotta" aria-hidden="true" />
              <dd>
                {trip.memberCount} {trip.memberCount === 1 ? 'member' : 'members'}
              </dd>
            </div>
          </dl>

          <Link
            to={`/trip/${trip.id}`}
            className="mt-auto inline-flex min-h-11 items-center gap-1.5 pt-1 text-sm font-semibold text-forest after:absolute after:inset-0 after:content-['']"
          >
            Open journal
            <span className="sr-only"> {trip.name}</span>
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  )
}
