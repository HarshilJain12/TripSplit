import type { SpendSummary } from './routeSpend'

/**
 * Tiny money indicator for canvas cards and connectors. Actual spend is solid
 * and bold; an estimate is italic, dashed and muted ("est. ₹3,000"), so the two
 * can never be mistaken for each other.
 */
export function SpendBadge({ spend, className = '' }: { spend: SpendSummary; className?: string }) {
  return (
    <span className={'inline-flex shrink-0 items-center gap-1 whitespace-nowrap ' + className} title={spend.label} aria-label={spend.label}>
      {spend.actual && <span className="rounded-sm bg-forest/10 px-1 font-bold tabular-nums text-forest-deep">{spend.actual}</span>}
      {!spend.actual && spend.estimate && (
        <span className="rounded-sm border border-dashed border-line-strong px-1 italic tabular-nums text-ink-muted">est. {spend.estimate}</span>
      )}
    </span>
  )
}
