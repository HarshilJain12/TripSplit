import { ListChecks } from 'lucide-react'
import type { PeopleSummary } from './participants'

/**
 * Tiny "who takes part" indicator for a stop card: up to three initials and a
 * count ("3/4"). An explicit list gets a checklist mark, so the difference
 * doesn't rely on colour alone; full sentence in the tooltip / accessible name.
 */
export function PeopleBadge({ people }: { people: PeopleSummary }) {
  return (
    <span className="flex shrink-0 items-center gap-1" title={people.label} role="img" aria-label={people.label}>
      <span className="flex -space-x-1.5" aria-hidden="true">
        {people.initials.map((p) => (
          <span
            key={p.id}
            className="flex size-4 items-center justify-center rounded-full border border-surface bg-forest/85 font-serif text-[0.5rem] font-semibold leading-none text-paper"
          >
            {/* One letter fits the tiny bubble; full names are in the label. */}
            {Array.from(p.text)[0]}
          </span>
        ))}
      </span>
      <span aria-hidden="true" className={'font-semibold ' + (people.undated ? 'italic text-ink-muted' : 'text-ink')}>
        {people.count}/{people.total}
      </span>
      {people.selected && <ListChecks className="size-3 text-forest" aria-hidden="true" />}
    </span>
  )
}
