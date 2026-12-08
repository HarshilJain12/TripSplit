import { formatMoney } from '@/domain/money'
import { formatBp, shareBp, type Category, type CategoryRow, type DayBucket } from '@/domain/report'
import { categoryMeta } from '@/features/expenses/expenseMeta'

/**
 * Hand-drawn SVG / CSS charts (no chart library). Geometry is derived from
 * integer basis points computed in domain/report; every chart is paired with
 * a plain table carrying the same figures, so nothing is colour-only or
 * picture-only.
 */

const CATEGORY_COLOR: Record<Category, string> = {
  stay: 'var(--color-forest)',
  food: 'var(--color-terracotta)',
  transport: 'var(--color-slate)',
  activities: 'var(--color-mustard)',
  shopping: 'var(--color-mustard-deep)',
  other: 'var(--color-ink-muted)',
}

/** Category doughnut: SVG circle segments with pathLength = 10 000 (one unit per basis point). */
export function CategoryDonut({ rows, total, currency }: { rows: CategoryRow[]; total: number; currency: string }) {
  const used = rows.filter((r) => r.total > 0)
  // Each segment starts where the previous ones end (integer basis points).
  const starts = used.map((_, i) => used.slice(0, i).reduce((s, x) => s + (x.bp ?? 0), 0))
  return (
    <div className="flex flex-col items-center gap-4">
      <svg viewBox="0 0 42 42" className="size-44 shrink-0" role="img" aria-label={`Spending by category, ${formatMoney(total, currency)} in total`}>
        <circle cx="21" cy="21" r="15.9" fill="none" stroke="var(--color-line)" strokeWidth="6" />
        {used.map((r, i) => {
          const bp = r.bp ?? 0
          return (
            <circle
              key={r.category}
              cx="21"
              cy="21"
              r="15.9"
              fill="none"
              stroke={CATEGORY_COLOR[r.category]}
              strokeWidth="6"
              pathLength={10000}
              strokeDasharray={`${bp} ${10000 - bp}`}
              strokeDashoffset={-starts[i]!}
              transform="rotate(-90 21 21)"
            />
          )
        })}
        <text x="21" y="20" textAnchor="middle" className="fill-ink-muted" style={{ fontSize: 3.2 }}>
          Total
        </text>
        <text x="21" y="25" textAnchor="middle" className="fill-ink font-semibold" style={{ fontSize: 4 }}>
          {formatMoney(total, currency, { compact: true })}
        </text>
      </svg>
      <table className="w-full text-sm">
        <caption className="sr-only">Actual spending by category</caption>
        <thead className="text-left text-xs uppercase tracking-wide text-ink-muted">
          <tr>
            <th scope="col" className="py-1 font-medium">
              Category
            </th>
            <th scope="col" className="py-1 pl-3 text-right font-medium">
              Amount
            </th>
            <th scope="col" className="py-1 pl-3 text-right font-medium">
              Share
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.category} className={r.total === 0 ? 'text-ink-muted' : ''}>
              <th scope="row" className="py-1.5 text-left font-normal">
                <span className="mr-2 inline-block size-3 rounded-sm align-[-1px]" style={{ background: CATEGORY_COLOR[r.category] }} aria-hidden="true" />
                {categoryMeta(r.category).label}
                {r.count > 0 && <span className="text-xs text-ink-muted"> · {r.count}</span>}
              </th>
              <td className="py-1.5 pl-3 text-right tabular-nums">{formatMoney(r.total, currency, { compact: true })}</td>
              <td className="py-1.5 pl-3 text-right tabular-nums">{formatBp(r.bp)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function bucketLabel(b: DayBucket): { short: string; long: string } {
  if (b.kind === 'before') return { short: 'Before', long: 'Paid before the trip' }
  if (b.kind === 'after') return { short: 'After', long: 'Paid after the planned dates' }
  const d = new Date(`${b.dayKey}T12:00:00Z`)
  const date = d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
  return { short: `D${b.day}`, long: `Day ${b.day} · ${date}` }
}

/** Day-wise spend: CSS columns (height = share of the busiest day) plus a table with running totals. */
export function DayBars({ buckets, currency }: { buckets: DayBucket[]; currency: string }) {
  const max = Math.max(0, ...buckets.map((b) => b.total))
  return (
    <div>
      <div className="relative overflow-x-auto pb-1" aria-hidden="true">
        <div className="flex h-40 min-w-max items-end gap-1.5 border-b border-line-strong px-1">
          {buckets.map((b) => {
            const h = shareBp(b.total, max) ?? 0
            const label = bucketLabel(b)
            return (
              <div key={b.dayKey ?? b.kind} className="flex w-10 flex-col items-center justify-end gap-1 self-stretch">
                {b.total > 0 && (
                  <span className="text-[10px] leading-none tabular-nums text-ink-muted">{formatMoney(b.total, currency, { compact: true })}</span>
                )}
                <div
                  className={`w-full rounded-t-sm ${b.kind === 'day' ? 'bg-forest' : 'bg-mustard'}`}
                  style={{
                    height: `${h / 100}%`,
                    minHeight: b.total > 0 ? 2 : 0,
                  }}
                />
                <span className="sr-only">{label.long}</span>
              </div>
            )
          })}
        </div>
        <div className="flex min-w-max gap-1.5 px-1 pt-1">
          {buckets.map((b) => (
            <span key={b.dayKey ?? b.kind} className="w-10 text-center text-[11px] text-ink-muted">
              {bucketLabel(b).short}
            </span>
          ))}
        </div>
      </div>
      <details className="mt-2 text-sm">
        <summary className="min-h-11 cursor-pointer py-2 font-semibold text-forest">Show the day-by-day table</summary>
        <table className="w-full">
          <caption className="sr-only">Actual spending per day, by the day it was paid</caption>
          <thead className="text-left text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              <th scope="col" className="py-1 font-medium">
                Day
              </th>
              <th scope="col" className="py-1 pl-3 text-right font-medium">
                Spent
              </th>
              <th scope="col" className="py-1 pl-3 text-right font-medium">
                Running total
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {buckets.map((b) => (
              <tr key={b.dayKey ?? b.kind} className={b.total === 0 ? 'text-ink-muted' : ''}>
                <th scope="row" className="py-1.5 text-left font-normal">
                  {bucketLabel(b).long}
                </th>
                <td className="py-1.5 pl-3 text-right tabular-nums">{formatMoney(b.total, currency, { compact: true })}</td>
                <td className="py-1.5 pl-3 text-right tabular-nums">{formatMoney(b.cumulative, currency, { compact: true })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}

export type PaidConsumedRow = {
  memberId: string
  name: string
  paid: number
  consumed: number
  net: number
}

/** Paid vs share, one pair of bars per person, scaled to the largest figure. */
export function PaidConsumedBars({ rows, currency }: { rows: PaidConsumedRow[]; currency: string }) {
  const max = Math.max(0, ...rows.flatMap((r) => [r.paid, r.consumed]))
  const w = (n: number) => `${(shareBp(n, max) ?? 0) / 100}%`
  const fmt = (n: number) => formatMoney(n, currency, { compact: true })
  return (
    <div>
      <p className="mb-3 flex flex-wrap gap-4 text-xs text-ink-muted" aria-hidden="true">
        <span>
          <span className="mr-1.5 inline-block h-2.5 w-4 rounded-sm bg-forest align-middle" /> Paid
        </span>
        <span>
          <span className="mr-1.5 inline-block h-2.5 w-4 rounded-sm bg-terracotta align-middle" /> Share (consumed)
        </span>
      </p>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.memberId}>
            <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="font-medium">{r.name}</span>
              <span className={`tabular-nums ${r.net > 0 ? 'text-forest' : r.net < 0 ? 'text-terracotta-deep' : 'text-ink-muted'}`}>
                {r.net === 0 ? 'Even' : r.net > 0 ? `+${fmt(r.net)}` : `−${fmt(-r.net)}`}
              </span>
            </p>
            <div className="mt-1 flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1" aria-hidden="true">
                  <div className="h-2.5 rounded-sm bg-forest" style={{ width: w(r.paid), minWidth: r.paid > 0 ? 2 : 0 }} />
                </div>
                <span className="w-28 shrink-0 text-right text-xs tabular-nums text-ink-muted">Paid {fmt(r.paid)}</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1" aria-hidden="true">
                  <div
                    className="h-2.5 rounded-sm bg-terracotta"
                    style={{
                      width: w(r.consumed),
                      minWidth: r.consumed > 0 ? 2 : 0,
                    }}
                  />
                </div>
                <span className="w-28 shrink-0 text-right text-xs tabular-nums text-ink-muted">Share {fmt(r.consumed)}</span>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
