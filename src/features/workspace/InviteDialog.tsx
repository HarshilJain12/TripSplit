import { useState } from 'react'
import { buildInviteUrl, formatJoinCode } from '@/features/trips/invite'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { errorText } from '@/hooks/useAsyncData'
import { rotateJoinCode, setJoinEnabled } from '@/services/trips'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { CopyField } from '@/ui/CopyField'
import { Dialog } from '@/ui/Dialog'

function InviteBody() {
  const { trip, isAdmin, reload } = useTripWorkspace()
  const [busy, setBusy] = useState<'rotate' | 'toggle' | null>(null)
  const [confirmRotate, setConfirmRotate] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const completed = trip.status === 'completed'
  const joinOpen = trip.join_enabled && !completed
  // The link is built from the origin the app is actually served from, so it is
  // correct on localhost, on Vercel previews and on the production domain.
  const url = buildInviteUrl(window.location.origin, trip.join_code)

  async function run(kind: 'rotate' | 'toggle', action: () => Promise<unknown>) {
    if (busy) return
    setBusy(kind)
    setError(null)
    try {
      await action()
      await reload()
      setConfirmRotate(false)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-muted">
        Anyone with this link or code can join <strong className="text-ink">{trip.name}</strong> as a member after signing
        in. They’ll see the trip only once they join.
      </p>

      {completed && <Alert variant="info">This trip is completed, so new people can’t join it.</Alert>}
      {!completed && !trip.join_enabled && (
        <Alert variant="info" title="Joining is turned off">
          The link and code below won’t work until {isAdmin ? 'you turn joining back on' : 'an admin turns joining back on'}.
        </Alert>
      )}
      {error && <Alert variant="error">{error}</Alert>}

      <CopyField label="Invitation link" display={url} copyLabel="Copy link" />
      <CopyField
        label="Join code"
        display={formatJoinCode(trip.join_code)}
        value={trip.join_code}
        copyLabel="Copy code"
        monospace
      />

      <p className="text-sm text-ink-muted">
        {joinOpen
          ? 'This invitation doesn’t expire. An admin can turn it off or replace it at any time.'
          : 'Invitations for this trip are currently not accepted.'}
      </p>

      {isAdmin && !completed && (
        <div className="flex flex-col gap-3 border-t border-line pt-4">
          <p className="text-sm font-semibold text-ink">Admin controls</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              loading={busy === 'toggle'}
              disabled={busy !== null}
              onClick={() => run('toggle', () => setJoinEnabled(trip.id, !trip.join_enabled))}
            >
              {trip.join_enabled ? 'Turn off joining' : 'Turn on joining'}
            </Button>
            {!confirmRotate && (
              <Button variant="secondary" disabled={busy !== null} onClick={() => setConfirmRotate(true)}>
                Create a new link and code
              </Button>
            )}
          </div>
          {confirmRotate && (
            <Alert variant="info" title="Replace the invitation?">
              <p>The current link and code will stop working immediately. People who already joined stay in the trip.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  loading={busy === 'rotate'}
                  disabled={busy !== null}
                  onClick={() => run('rotate', () => rotateJoinCode(trip.id))}
                >
                  Replace it
                </Button>
                <Button variant="ghost" disabled={busy !== null} onClick={() => setConfirmRotate(false)}>
                  Keep the current one
                </Button>
              </div>
            </Alert>
          )}
        </div>
      )}
    </div>
  )
}

export function InviteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Invite friends">
      <InviteBody />
    </Dialog>
  )
}
