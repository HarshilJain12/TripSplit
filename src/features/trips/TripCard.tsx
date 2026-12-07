import { Link } from 'react-router'
import { ArrowRight, CalendarDays, Users } from 'lucide-react'
import { returnDestination, STATUS_LABEL } from '@/features/trips/display'
import { formatDateRange } from '@/lib/format'
import type { TripListItem } from '@/services/trips'
import { TicketLabel } from '@/ui/TicketLabel'

/** Postcard-style trip card: an airmail-striped edge, a stamp-like status label, and one clear action. */
export function TripCard({ trip }: { trip: TripListItem }) {
  const back = returnDestination(trip)
  const returnsElsewhere = back !== trip.origin_label

  return (
    <article className="group relative overflow-hidden rounded-lg border border-line bg-surface shadow-card transition-shadow focus-within:shadow-pop hover:shadow-pop">
      {/* airmail edge */}
      <div
        aria-hidden="true"
        className="h-1.5 bg-[repeating-linear-gradient(135deg,var(--color-terracotta)_0_10px,var(--color-surface)_10px_16px,var(--color-forest)_16px_26px,var(--color-surface)_26px_32px)]"
      />
      <div className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TicketLabel>{STATUS_LABEL[trip.status]}</TicketLabel>
          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
            {trip.myRole === 'admin' ? 'Admin' : 'Member'}
          </span>
        </div>

        <h3 className="mt-3 break-words text-2xl">{trip.name}</h3>
        <p className="mt-1 break-words text-ink">
          {trip.origin_label} <span aria-label="to">→</span> {trip.destination_label}
          {returnsElsewhere && <span className="text-ink-muted"> → {back}</span>}
        </p>

        <dl className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 border-t border-dashed border-line-strong pt-3 text-sm text-ink-muted">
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
          className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-forest after:absolute after:inset-0 after:content-['']"
        >
          Open trip
          <span className="sr-only"> {trip.name}</span>
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  )
}
