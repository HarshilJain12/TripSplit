import { useState } from 'react'
import { Flag, Lock, LockOpen, PlayCircle } from 'lucide-react'
import { formatPoint } from '@/domain/timing'
import { CloseTripDialog, ReopenTripDialog } from '@/features/report/TripClosureDialogs'
import { STATUS_LABEL } from '@/features/trips/display'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { errorText } from '@/hooks/useAsyncData'
import { startTrip } from '@/services/trips'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'

/**
 * Trip lifecycle: Planning → Ongoing (admin "Start trip") → Completed (admin
 * "Close trip", with the final summary) → Ongoing again (admin "Reopen").
 */
export function TripLifecycle() {
  const { trip, isAdmin, reload } = useTripWorkspace()
  const [confirm, setConfirm] = useState(false)
  const [closure, setClosure] = useState<'close' | 'reopen' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function start() {
    setBusy(true)
    setError(null)
    try {
      await startTrip(trip.id)
      await reload()
      setConfirm(false)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const when = trip.started_at ? formatPoint({ iso: trip.started_at, tbd: false }, trip.timezone) : null

  return (
    <section
      aria-labelledby="lifecycle-heading"
      className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4 shadow-card sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-forest/10 text-forest">
          <Flag className="size-4" />
        </span>
        <div>
          <h3 id="lifecycle-heading" className="text-base">
            Trip status: {STATUS_LABEL[trip.status]}
          </h3>
          <p className="text-sm text-ink-muted">
            {trip.status === 'planning' &&
              (isAdmin ? 'Still planning. Start the trip when the group sets off.' : 'Still planning. An admin starts the trip when the group sets off.')}
            {trip.status === 'ongoing' &&
              `On the road${when ? ` since ${when}` : ''}. ${isAdmin ? 'Close the trip once every expense is recorded; the report then becomes final.' : 'An admin closes the trip when every expense is recorded.'}`}
            {trip.status === 'completed' && 'Completed. The report is final and the trip is read-only unless an admin reopens it.'}
          </p>
        </div>
      </div>
      {isAdmin && (
        <div className="flex shrink-0 flex-wrap gap-2">
          {trip.status === 'planning' && (
            <Button onClick={() => setConfirm(true)}>
              <PlayCircle className="size-4" aria-hidden="true" /> Start the trip
            </Button>
          )}
          {trip.status !== 'completed' && (
            <Button variant={trip.status === 'planning' ? 'ghost' : 'primary'} onClick={() => setClosure('close')}>
              <Lock className="size-4" aria-hidden="true" /> Close trip
            </Button>
          )}
          {trip.status === 'completed' && (
            <Button variant="secondary" onClick={() => setClosure('reopen')}>
              <LockOpen className="size-4" aria-hidden="true" /> Reopen trip
            </Button>
          )}
        </div>
      )}

      <CloseTripDialog open={closure === 'close'} onClose={() => setClosure(null)} />
      <ReopenTripDialog open={closure === 'reopen'} onClose={() => setClosure(null)} />

      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Start the trip?">
        <div className="flex flex-col gap-3">
          <p>
            <strong>{trip.name}</strong> becomes <strong>Ongoing</strong> for everyone, and the start time (now) is recorded. You can keep editing the itinerary
            and who takes part.
          </p>
          <p className="text-sm text-ink-muted">
            Nobody’s travel dates change. People who join from now on start travelling from the moment they join, unless an admin sets another time on the
            Members page.
          </p>
          {error && <Alert variant="error">{error}</Alert>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirm(false)} disabled={busy}>
              Not yet
            </Button>
            <Button onClick={() => void start()} loading={busy}>
              Start the trip
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  )
}
