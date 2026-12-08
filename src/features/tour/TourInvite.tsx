import { Dialog } from '@/ui/Dialog'
import { Button } from '@/ui/Button'
import { CompassRose } from '@/features/route/journalArt'

/** First-visit invitation. Entirely optional: closing it (×, Esc, backdrop) counts as "explore on my own". */
export function TourInvite({ open, onStart, onDismiss }: { open: boolean; onStart: () => void; onDismiss: () => void }) {
  return (
    <Dialog open={open} onClose={onDismiss} title="Every journey starts somewhere.">
      <div className="flex items-start gap-4">
        <div className="hidden shrink-0 sm:block">
          <CompassRose size={84} />
        </div>
        <div>
          <p className="hand text-[1.375rem] leading-tight text-terracotta-deep">Welcome aboard, traveller.</p>
          <p className="mt-2 text-ink">
            New to TripSplit? Take a quick guided tour and discover how to plan, explore and settle expenses with your travel companions.
          </p>
          <p className="mt-2 text-sm text-ink-muted">Ten short stops, about a minute. You can leave at any point and replay it from Help (?).</p>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onDismiss}>
          I’ll explore on my own
        </Button>
        <Button onClick={onStart} data-autofocus>
          Take me on a tour
        </Button>
      </div>
    </Dialog>
  )
}
