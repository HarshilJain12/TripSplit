import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { formatMoney } from '@/domain/money'
import { settle } from '@/domain/settlement'
import { useExpenses } from '@/features/expenses/expensesContext'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { errorText } from '@/hooks/useAsyncData'
import { TripServiceError } from '@/features/trips/messages'
import { closeTrip, ledgerFingerprint, reopenTrip } from '@/services/trips'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { Spinner } from '@/ui/Spinner'

/**
 * Close trip: the admin sees the final summary, then confirms. The ledger
 * fingerprint is fetched BEFORE the summary is reloaded, so what is shown is
 * at least as new as what is confirmed; if anything changed in between, the
 * database refuses ('ledger_changed') and the dialog reloads.
 */
export function CloseTripDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Close the trip?">
      {/* Mounted only while open, so every opening loads fresh figures. */}
      <CloseTripBody onClose={onClose} />
    </Dialog>
  )
}

function CloseTripBody({ onClose }: { onClose: () => void }) {
  const { trip, members, reload } = useTripWorkspace()
  const ledger = useExpenses()
  const navigate = useNavigate()
  const [fingerprint, setFingerprint] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const reloadLedger = ledger.reload

  const [attempt, setAttempt] = useState(0)

  // Fingerprint FIRST, then the figures: the summary shown is never older than what is confirmed.
  useEffect(() => {
    let alive = true
    ledgerFingerprint(trip.id)
      .then(async (fp) => {
        await reloadLedger()
        if (alive) setFingerprint(fp)
      })
      .catch((e: unknown) => {
        if (alive) setLoadError(errorText(e))
      })
    return () => {
      alive = false
    }
  }, [trip.id, reloadLedger, attempt])

  const prepare = () => {
    setFingerprint(null)
    setLoadError(null)
    setAttempt((n) => n + 1)
  }

  const currency = trip.currency_code
  const nameOf = (id: string) => members.find((m) => m.id === id)?.displayName ?? 'Former member'
  const plan = useMemo(() => {
    try {
      return settle(ledger.balances.map((b) => ({ memberId: b.memberId, net: b.net })))
    } catch {
      return null
    }
  }, [ledger.balances])

  async function confirm() {
    if (!fingerprint) return
    setBusy(true)
    setError(null)
    try {
      await closeTrip(trip.id, fingerprint)
      await reload()
      onClose()
      navigate(`/trip/${trip.id}/analysis`)
    } catch (e) {
      setError(errorText(e))
      if (e instanceof TripServiceError && e.conflict) prepare()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {loadError ? (
        <>
          <Alert variant="error">{loadError}</Alert>
          <div className="flex justify-end">
            <Button onClick={prepare}>Try again</Button>
          </div>
        </>
      ) : !fingerprint ? (
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Spinner /> Loading the final figures…
        </p>
      ) : (
        <>
          <p>
            Closing makes <strong>{trip.name}</strong> <strong>Completed</strong> for everyone. Expenses, the budget, the itinerary and who takes part become
            read-only, and the report below becomes final.
          </p>
          <dl className="grid grid-cols-2 gap-2 rounded-md border border-line bg-paper-deep/40 p-3 text-sm">
            <dt className="text-ink-muted">Total spent</dt>
            <dd className="text-right font-semibold tabular-nums">{formatMoney(ledger.total, currency)}</dd>
            <dt className="text-ink-muted">Expenses</dt>
            <dd className="text-right tabular-nums">{ledger.expenses.length}</dd>
            <dt className="text-ink-muted">Payments to settle</dt>
            <dd className="text-right tabular-nums">{plan ? plan.transfers.length : '—'}</dd>
          </dl>
          {plan && plan.transfers.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm">
              {plan.transfers.map((t) => (
                <li key={`${t.from}>${t.to}`} className="flex justify-between gap-3">
                  <span>
                    {nameOf(t.from)} → {nameOf(t.to)}
                  </span>
                  <span className="tabular-nums">{formatMoney(t.amount, currency)}</span>
                </li>
              ))}
            </ul>
          )}
          {plan && plan.transfers.length === 0 && <p className="text-sm text-ink-muted">Everyone is already settled.</p>}
          {!plan && <Alert variant="error">The balances don’t add up, so the trip can’t be closed safely. Reload the page.</Alert>}
          <p className="text-sm text-ink-muted">
            TripSplit doesn’t move money; settle up between yourselves. An admin can reopen the trip later if something was missed.
          </p>
          {error && <Alert variant="error">{error}</Alert>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Keep it open
            </Button>
            <Button onClick={() => void confirm()} loading={busy} disabled={!plan}>
              Close the trip
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

export function ReopenTripDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { trip, reload } = useTripWorkspace()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      await reopenTrip(trip.id)
      await reload()
      onClose()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Reopen the trip?">
      <div className="flex flex-col gap-3">
        <p>
          <strong>{trip.name}</strong> goes back to <strong>Ongoing</strong>. Members can add, edit and delete expenses again, so the report and the settlement
          plan become preliminary until the trip is closed again.
        </p>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Keep it closed
          </Button>
          <Button onClick={() => void confirm()} loading={busy}>
            Reopen the trip
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
