import { useState } from 'react'
import { Flag, PlayCircle } from 'lucide-react'
import { formatPoint } from '@/domain/timing'
import { STATUS_LABEL } from '@/features/trips/display'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { errorText } from '@/hooks/useAsyncData'
import { startTrip } from '@/services/trips'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'

/**
 * Trip lifecycle: Planning → Ongoing (admin "Start trip") → Completed.
 * Closing/reopening exists in the database (set_trip_status) but is not offered
 * here until the final report and settlement exist (Phase 8), so nothing
 * promises a report that isn't built yet.
 */
export function TripLifecycle() {
  const { trip, isAdmin, reload } = useTripWorkspace()
  const [confirm, setConfirm] = useState(false)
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
    <section aria-labelledby="lifecycle-heading" className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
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
            {trip.status === 'ongoing' && `On the road${when ? ` since ${when}` : ''}. Closing the trip comes with the final report and settlement.`}
            {trip.status === 'completed' && 'Completed. The trip is read-only unless an admin reopens it.'}
          </p>
        </div>
      </div>
      {trip.status === 'planning' && isAdmin && (
        <Button onClick={() => setConfirm(true)} className="shrink-0">
          <PlayCircle className="size-4" aria-hidden="true" /> Start the trip
        </Button>
      )}

      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Start the trip?">
        <div className="flex flex-col gap-3">
          <p>
            <strong>{trip.name}</strong> becomes <strong>Ongoing</strong> for everyone, and the start time (now) is recorded. You can keep editing the
            itinerary and who takes part.
          </p>
          <p className="text-sm text-ink-muted">
            Nobody’s travel dates change. People who join from now on start travelling from the moment they join, unless an admin sets
            another time on the Members page.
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
