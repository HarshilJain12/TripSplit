import { useCallback, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { CalendarDays, Ticket, Users } from 'lucide-react'
import { parseJoinCode } from '@/features/trips/invite'
import { STATUS_LABEL } from '@/features/trips/display'
import { errorText, useAsyncData } from '@/hooks/useAsyncData'
import { formatDateRange } from '@/lib/format'
import { joinTrip, previewTrip } from '@/services/trips'
import type { PreviewTripRow } from '@/types/database'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { buttonClass } from '@/ui/buttonStyles'
import { EmptyState } from '@/ui/EmptyState'
import { LoadingState } from '@/ui/Spinner'
import { TicketLabel } from '@/ui/TicketLabel'

function InvalidInvite() {
  return (
    <EmptyState icon={<Ticket className="size-10" />} title="This invitation isn’t valid">
      <p>
        The link or code may have been mistyped, replaced with a newer one, or turned off by the trip’s admin. Ask your
        friend for a fresh invitation.
      </p>
      <Link to="/trips" className={buttonClass('secondary', 'mt-4')}>
        Back to my trips
      </Link>
    </EmptyState>
  )
}

function Invitation({ code, trip }: { code: string; trip: PreviewTripRow }) {
  const navigate = useNavigate()
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Guards against double-clicks and repeated acceptance (join is idempotent server-side too).
  const inFlight = useRef(false)

  const completed = trip.trip_status === 'completed'

  async function accept() {
    if (inFlight.current) return
    inFlight.current = true
    setJoining(true)
    setError(null)
    try {
      const id = await joinTrip(code)
      navigate(`/trip/${id}`, { replace: true })
    } catch (e) {
      setError(errorText(e))
      inFlight.current = false
      setJoining(false)
    }
  }

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-card">
      <div
        aria-hidden="true"
        className="h-1.5 bg-[repeating-linear-gradient(135deg,var(--color-terracotta)_0_10px,var(--color-surface)_10px_16px,var(--color-forest)_16px_26px,var(--color-surface)_26px_32px)]"
      />
      <div className="p-5 sm:p-6">
        <p className="chapter text-sm">{trip.host_name} invited you to</p>
        <h1 className="mt-1 break-words text-3xl">{trip.trip_name}</h1>
        <p className="mt-2 text-lg">
          {trip.origin} <span aria-label="to">→</span> {trip.destination}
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
              {trip.active_members} {trip.active_members === 1 ? 'member' : 'members'}
            </dd>
          </div>
          <div className="flex items-center">
            <dt className="sr-only">Status</dt>
            <dd>
              <TicketLabel>{STATUS_LABEL[trip.trip_status]}</TicketLabel>
            </dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-col gap-3">
          {error && (
            <Alert variant="error" title="We couldn’t add you to the trip">
              {error}
            </Alert>
          )}

          {trip.already_member ? (
            <>
              <Alert variant="info">You’re already part of this trip.</Alert>
              <div>
                <Link to={`/trip/${trip.trip_id}`} replace className={buttonClass('primary')}>
                  Open trip
                </Link>
              </div>
            </>
          ) : completed ? (
            <>
              <Alert variant="info">This trip has been completed, so it isn’t accepting new members.</Alert>
              <div>
                <Link to="/trips" className={buttonClass('secondary')}>
                  Back to my trips
                </Link>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-ink-muted">
                You’ll join as a member and be able to see and edit the shared plan. You can’t see anything else about the
                trip until you join.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={accept} loading={joining}>
                  {joining ? 'Joining…' : error ? 'Try again' : 'Join this trip'}
                </Button>
                <Link to="/trips" className={buttonClass('ghost')}>
                  Not now
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function Preview({ code }: { code: string }) {
  const load = useCallback(() => previewTrip(code), [code])
  const preview = useAsyncData(load)

  if (preview.loading) return <LoadingState label="Checking the invitation…" />
  if (preview.error) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Alert variant="error" title="We couldn’t check this invitation">
          {preview.error}
        </Alert>
        <Button variant="secondary" onClick={preview.reload}>
          Try again
        </Button>
      </div>
    )
  }
  if (!preview.data) return <InvalidInvite />
  return <Invitation code={code} trip={preview.data} />
}

/**
 * /join/:code — reached from an invite link. Signed-out visitors never get here:
 * ProtectedRoute sends them to /login?next=/join/CODE and back after signing in.
 */
export default function JoinTripPage() {
  const { code: raw } = useParams()
  const code = parseJoinCode(raw)

  return (
    <div className="mx-auto max-w-xl px-4 py-8 sm:px-6 sm:py-12">{code ? <Preview key={code} code={code} /> : <InvalidInvite />}</div>
  )
}
