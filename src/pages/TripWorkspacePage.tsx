import { useCallback } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft, LockKeyhole } from 'lucide-react'
import { useAsyncData } from '@/hooks/useAsyncData'
import { formatDateRange, isUuid } from '@/lib/format'
import { getTrip } from '@/services/trips'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { buttonClass } from '@/ui/buttonStyles'
import { EmptyState } from '@/ui/EmptyState'
import { LoadingState } from '@/ui/Spinner'
import { TicketLabel } from '@/ui/TicketLabel'

function NotFound() {
  return (
    <EmptyState icon={<LockKeyhole className="size-10" />} title="Trip not found">
      <p>This trip doesn&apos;t exist, or you&apos;re not a member of it.</p>
      <Link to="/trips" className={buttonClass('secondary', 'mt-4')}>
        Back to my trips
      </Link>
    </EmptyState>
  )
}

function Workspace({ id }: { id: string }) {
  const load = useCallback(() => getTrip(id), [id])
  const trip = useAsyncData(load)

  if (trip.loading) return <LoadingState label="Opening trip…" />
  if (trip.error) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Alert variant="error" title="We couldn't open this trip">
          {trip.error}
        </Alert>
        <Button variant="secondary" onClick={trip.reload}>
          Try again
        </Button>
      </div>
    )
  }
  if (!trip.data) return <NotFound />

  const t = trip.data
  return (
    <>
      <TicketLabel>{t.status}</TicketLabel>
      <h1 className="mt-3 text-3xl sm:text-4xl">{t.name}</h1>
      <p className="mt-2 text-lg text-ink-muted">
        {t.origin_label} → {t.destination_label} · {formatDateRange(t.start_date, t.end_date)}
      </p>
      <div className="mt-8">
        <EmptyState icon={<LockKeyhole className="size-10" />} title="Workspace coming soon">
          <p>The canvas, timeline, expenses, members and analysis views for this trip are built in the next phases.</p>
        </EmptyState>
      </div>
    </>
  )
}

export default function TripWorkspacePage() {
  const { id } = useParams()

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <Link to="/trips" className="mb-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-forest">
        <ArrowLeft className="size-4" aria-hidden="true" />
        My trips
      </Link>
      {isUuid(id) ? <Workspace key={id} id={id} /> : <NotFound />}
    </div>
  )
}
