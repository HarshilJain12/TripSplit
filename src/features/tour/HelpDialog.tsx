import { useState } from 'react'
import { CircleHelp, Compass } from 'lucide-react'
import { Dialog } from '@/ui/Dialog'
import { Button } from '@/ui/Button'
import { useTour } from './tourContext'

const CONTROLS: readonly [string, string][] = [
  ['Pan', 'Drag the paper (one finger on a phone).'],
  ['Zoom', 'Scroll or pinch, or use − and +; the frame button fits the whole journey.'],
  ['Tidy the page', 'Drag a card or a group’s header. Your itinerary order never changes; Auto Arrange puts everything back. (Computer layout only.)'],
  ['Phone or computer', 'Phone layout runs the journey top to bottom; computer layout runs it left to right. Switch in the canvas toolbar.'],
  ['Insert a stop', 'Click the + on a connection; Add stop adds one at the end.'],
  ['Open details', 'Click a stop or a connection’s vehicle; “Open page” opens a location group.'],
  ['Jump around', 'Departure, Exploration, Return and the Places list in the toolbar.'],
  ['Record an expense', 'Add expense in the header, from any view.'],
]

/** Small, persistent “?” button: replay the guided tour or read the basic controls. */
export function HelpButton({ className = '' }: { className?: string }) {
  const [open, setOpen] = useState(false)
  const { start } = useTour()
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Help: guided tour and controls"
        title="Help"
        data-tour="help"
        className={'inline-flex size-11 shrink-0 items-center justify-center rounded-md text-forest hover:bg-forest/10 ' + className}
      >
        <CircleHelp className="size-5" aria-hidden="true" />
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Help">
        <Button
          data-autofocus
          onClick={() => {
            setOpen(false)
            start()
          }}
        >
          <Compass className="size-4" aria-hidden="true" /> Restart guided tour
        </Button>
        <h3 className="mt-5 font-serif text-lg">Basic controls</h3>
        <dl className="mt-2 divide-y divide-line text-sm">
          {CONTROLS.map(([term, text]) => (
            <div key={term} className="grid gap-x-3 py-2 sm:grid-cols-[9rem_1fr]">
              <dt className="font-semibold text-ink">{term}</dt>
              <dd className="text-ink-muted">{text}</dd>
            </div>
          ))}
        </dl>
      </Dialog>
    </>
  )
}
