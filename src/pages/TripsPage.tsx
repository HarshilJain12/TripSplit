import { useCallback, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Compass, Plus, Sparkles, Ticket } from 'lucide-react'
import { useAuth } from '@/features/auth/useAuth'
import { JoinCodeDialog } from '@/features/trips/JoinCodeDialog'
import { TripCard } from '@/features/trips/TripCard'
import { useAsyncData } from '@/hooks/useAsyncData'
import { getMyProfile } from '@/services/profiles'
import { createDemoTrip, listMyTrips, type TripListItem } from '@/services/trips'
import type { TripStatus } from '@/types/database'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { buttonClass } from '@/ui/buttonStyles'
import { EmptyState } from '@/ui/EmptyState'
import { tripErrorMessage } from '@/features/trips/messages'
import { LoadingState } from '@/ui/Spinner'

const GROUPS: Array<{ status: TripStatus; title: string; blurb: string }> = [
  { status: 'ongoing', title: 'On the road', blurb: 'Trips happening now' },
  { status: 'planning', title: 'Coming up', blurb: 'Still being planned' },
  { status: 'completed', title: 'Past adventures', blurb: 'Closed and settled' },
]

function byStart(a: TripListItem, b: TripListItem, dir: 1 | -1) {
  return a.start_date === b.start_date ? a.name.localeCompare(b.name) : (a.start_date < b.start_date ? -1 : 1) * dir
}

export default function TripsPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const [joinOpen, setJoinOpen] = useState(false)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [demoBusy, setDemoBusy] = useState(false)
  const [demoError, setDemoError] = useState<string | null>(null)

  async function openDemo() {
    setDemoBusy(true)
    setDemoError(null)
    try {
      const id = await createDemoTrip()
      navigate(`/trip/${id}`)
    } catch (e) {
      setDemoError(e instanceof Error ? e.message : tripErrorMessage(null))
      setDemoBusy(false)
    }
  }

  const loadProfile = useCallback(() => getMyProfile(userId), [userId])
  const loadTrips = useCallback(() => listMyTrips(userId), [userId])
  const profile = useAsyncData(loadProfile)
  const trips = useAsyncData(loadTrips)

  const metaName = typeof user?.user_metadata?.display_name === 'string' ? user.user_metadata.display_name : null
  const name = profile.data?.display_name ?? metaName
  const list = trips.data ?? []

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="chapter text-[0.8125rem]">Your travel journal</p>
          <h1 className="mt-1 text-3xl sm:text-4xl">{name ? `Welcome, ${name}` : 'Your trips'}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/trips/new" className={buttonClass('primary')}>
            <Plus className="size-4" aria-hidden="true" />
            Create trip
          </Link>
          <Button variant="secondary" onClick={() => setJoinOpen(true)}>
            <Ticket className="size-4" aria-hidden="true" />
            Join trip
          </Button>
          <Button variant="ghost" onClick={openDemo} disabled={demoBusy}>
            <Sparkles className="size-4" aria-hidden="true" />
            {demoBusy ? 'Preparing demo…' : 'Try the demo trip'}
          </Button>
        </div>
      </div>

      {params.get('demo') === '1' ? (
        <div className="mt-6 rounded-lg border border-line bg-surface p-4 shadow-card sm:flex sm:items-center sm:justify-between sm:gap-4">
          <div>
            <p className="font-semibold">Explore a ready-made trip</p>
            <p className="mt-1 text-sm text-ink-muted">
              “Manali Diaries (demo)” is created just for you, with three sample companions, a full route and 13 expenses. Change
              anything; nobody else can see it.
            </p>
          </div>
          <Button className="mt-3 shrink-0 sm:mt-0" onClick={openDemo} disabled={demoBusy}>
            {demoBusy ? 'Preparing demo…' : 'Open the demo trip'}
          </Button>
        </div>
      ) : null}
      {demoError ? (
        <div className="mt-4">
          <Alert variant="error" title="Couldn’t create the demo trip">
            {demoError}
          </Alert>
        </div>
      ) : null}

      <div className="mt-8">
        {trips.loading ? (
          <LoadingState label="Loading your trips…" />
        ) : trips.error ? (
          <div className="flex flex-col items-start gap-3">
            <Alert variant="error" title="We couldn’t load your trips">
              {trips.error}
            </Alert>
            <Button variant="secondary" onClick={trips.reload}>
              Try again
            </Button>
          </div>
        ) : list.length === 0 ? (
          <EmptyState icon={<Compass className="size-10" />} title="No trips yet">
            <p>Start a new trip for your group, or join one a friend has already set up with their link or code.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link to="/trips/new" className={buttonClass('primary')}>
                Create your first trip
              </Link>
              <Button variant="secondary" onClick={() => setJoinOpen(true)}>
                Join with a code
              </Button>
              <Button variant="ghost" onClick={openDemo} disabled={demoBusy}>
                Try the demo trip
              </Button>
            </div>
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-10">
            {GROUPS.map((g, gi) => {
              const items = list.filter((t) => t.status === g.status).sort((a, b) => byStart(a, b, g.status === 'completed' ? -1 : 1))
              if (items.length === 0) return null
              return (
                <section key={g.status} aria-labelledby={`group-${g.status}`}>
                  <h2 id={`group-${g.status}`} className="text-2xl">
                    {g.title} <span className="text-base font-normal text-ink-muted">· {g.blurb}</span>
                  </h2>
                  <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                    {items.map((t) => (
                      <li key={t.id}>
                        <TripCard trip={t} />
                      </li>
                    ))}
                    {/* A blank postcard after the first group of trips: start the next journey. */}
                    {GROUPS.findIndex((x) => list.some((t) => t.status === x.status)) === gi && (
                      <li>
                        <Link
                          to="/trips/new"
                          className="flex h-full min-h-44 flex-col items-center justify-center gap-1 rounded-[2px] border-2 border-dashed border-line-strong bg-surface/50 p-6 text-center text-forest hover:border-forest hover:bg-surface"
                        >
                          <Plus className="size-6" aria-hidden="true" />
                          <span className="hand text-[1.75rem] leading-none">A new journey</span>
                          <span className="text-sm text-ink-muted">Create a trip and invite your group</span>
                        </Link>
                      </li>
                    )}
                  </ul>
                </section>
              )
            })}
          </div>
        )}
      </div>

      <JoinCodeDialog open={joinOpen} onClose={() => setJoinOpen(false)} />
    </div>
  )
}
