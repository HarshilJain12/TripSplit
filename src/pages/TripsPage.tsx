import { useCallback } from 'react'
import { Link } from 'react-router'
import { Compass } from 'lucide-react'
import { useAuth } from '@/features/auth/useAuth'
import { useAsyncData } from '@/hooks/useAsyncData'
import { formatDateRange } from '@/lib/format'
import { getMyProfile } from '@/services/profiles'
import { listMyTrips } from '@/services/trips'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { EmptyState } from '@/ui/EmptyState'
import { LoadingState } from '@/ui/Spinner'
import { TicketLabel } from '@/ui/TicketLabel'

export default function TripsPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''

  const loadProfile = useCallback(() => getMyProfile(userId), [userId])
  const profile = useAsyncData(loadProfile)
  const trips = useAsyncData(listMyTrips)

  const metaName = typeof user?.user_metadata?.display_name === 'string' ? user.user_metadata.display_name : null
  const name = profile.data?.display_name ?? metaName

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <p className="chapter text-sm">Your travel journal</p>
      <h1 className="mt-1 text-3xl sm:text-4xl">{name ? `Welcome, ${name}` : 'Your trips'}</h1>

      <section className="mt-8" aria-labelledby="trips-heading">
        <h2 id="trips-heading" className="text-2xl">
          Your trips
        </h2>

        <div className="mt-5">
          {trips.loading ? (
            <LoadingState label="Loading your trips…" />
          ) : trips.error ? (
            <div className="flex flex-col items-start gap-3">
              <Alert variant="error" title="We couldn't load your trips">
                {trips.error}
              </Alert>
              <Button variant="secondary" onClick={trips.reload}>
                Try again
              </Button>
            </div>
          ) : (trips.data ?? []).length === 0 ? (
            <EmptyState icon={<Compass className="size-10" />} title="No trips yet">
              <p>
                Trips you create or join will appear here. Creating and joining trips is the next feature on the list.
              </p>
            </EmptyState>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {(trips.data ?? []).map((trip) => (
                <li key={trip.id}>
                  <Link
                    to={`/trip/${trip.id}`}
                    className="block rounded-lg border border-line bg-surface p-5 shadow-card transition-colors hover:border-forest"
                  >
                    <TicketLabel>{trip.status}</TicketLabel>
                    <h3 className="mt-3 text-xl">{trip.name}</h3>
                    <p className="mt-1 text-ink-muted">
                      {trip.origin_label} → {trip.destination_label}
                    </p>
                    <p className="mt-1 text-sm text-ink-muted">{formatDateRange(trip.start_date, trip.end_date)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  )
}
