import { Monitor, Smartphone } from 'lucide-react'
import { Dialog } from '@/ui/Dialog'
import {
  getChosenCanvasOrientation,
  setCanvasOrientation,
  suggestedOrientation,
  type CanvasOrientation,
} from '@/lib/canvasOrientation'

const OPTIONS: { value: CanvasOrientation; icon: typeof Monitor; title: string; text: string }[] = [
  { value: 'vertical', icon: Smartphone, title: 'On a phone', text: 'Your journey runs top to bottom, so you scroll through it like a notebook.' },
  { value: 'horizontal', icon: Monitor, title: 'On a computer', text: 'Your journey runs left to right across a wide page, chapter by chapter.' },
]

/**
 * Asked once per device, before anything else: how should the journey be laid
 * out on this screen? Closing without choosing keeps the suggestion for this
 * screen size. It can be switched any time from the canvas toolbar.
 */
export function LayoutChoiceDialog({ open }: { open: boolean }) {
  const suggested = suggestedOrientation()
  const choose = (value: CanvasOrientation) => setCanvasOrientation(value)
  // Suggested option first.
  const options = [...OPTIONS].sort((a, b) => (a.value === suggested ? -1 : b.value === suggested ? 1 : 0))
  return (
    <Dialog
      open={open}
      // The native dialog also reports "close" right after a choice: keep that choice.
      onClose={() => {
        if (getChosenCanvasOrientation() === null) choose(suggested)
      }}
      title="Where are you planning from?"
    >
      <p className="text-ink">TripSplit lays out your journey to suit your screen. You can switch at any time from the canvas toolbar.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {options.map((o) => {
          const Icon = o.icon
          const isSuggested = o.value === suggested
          return (
            <button
              key={o.value}
              type="button"
              onClick={() => choose(o.value)}
              data-autofocus={isSuggested ? true : undefined}
              className={
                'journal-sheet flex min-h-11 flex-col items-start gap-1.5 rounded-md p-4 text-left hover:border-forest hover:bg-forest/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ' +
                (isSuggested ? 'border-forest ring-1 ring-forest/40' : '')
              }
            >
              <span className="flex w-full items-center gap-2">
                <Icon className="size-5 text-forest" aria-hidden="true" />
                <span className="font-serif text-lg font-semibold text-ink">{o.title}</span>
                {isSuggested && <span className="typewriter ml-auto text-[0.625rem] uppercase text-terracotta-deep">Suggested</span>}
              </span>
              <span className="text-sm text-ink-muted">{o.text}</span>
            </button>
          )
        })}
      </div>
    </Dialog>
  )
}
