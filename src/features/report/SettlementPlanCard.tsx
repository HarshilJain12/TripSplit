import { useState } from 'react'
import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { formatMoney } from '@/domain/money'
import { transfersFor, type SettlementPlan } from '@/domain/settlement'
import { Alert } from '@/ui/Alert'

type Props = {
  plan: SettlementPlan | null
  error: string | null
  currency: string
  meId: string | null
  nameOf: (memberId: string) => string
  /** Final (trip closed) or preliminary (expenses can still change). */
  final: boolean
}

/**
 * Who pays whom. The plan comes from domain/settlement: the exact minimum
 * number of payments for up to 16 people with a non-zero balance, a
 * deterministic "simplified" plan above that. It never claims to be optimal
 * when it is not.
 */
export function SettlementPlanCard({ plan, error, currency, meId, nameOf, final }: Props) {
  const [mineOnly, setMineOnly] = useState(false)
  const fmt = (n: number) => formatMoney(n, currency)

  if (error || !plan) return <Alert variant="error">{error ?? 'No settlement plan.'}</Alert>

  const mine = meId ? transfersFor(plan, meId) : null
  const shown = mineOnly && meId ? plan.transfers.filter((t) => t.from === meId || t.to === meId) : plan.transfers
  const label = (id: string) => (id === meId ? 'You' : nameOf(id))

  if (plan.transfers.length === 0) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-forest/30 bg-success-soft p-4 text-forest-deep">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-semibold">Everyone is settled</p>
          <p className="text-sm">Every balance is exactly zero, so nobody needs to pay anyone.</p>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          <strong>
            {plan.transfers.length} {plan.transfers.length === 1 ? 'payment' : 'payments'}
          </strong>{' '}
          · {fmt(plan.totalTransferred)} changes hands
        </p>
        {meId && (
          <div role="group" aria-label="Show payments" className="inline-flex rounded-md border border-line-strong p-0.5 text-sm">
            {[false, true].map((m) => (
              <button
                key={String(m)}
                type="button"
                aria-pressed={mineOnly === m}
                onClick={() => setMineOnly(m)}
                className={`min-h-10 rounded-sm px-3 ${mineOnly === m ? 'bg-forest text-paper' : 'text-ink'}`}
              >
                {m ? 'Mine' : 'Everyone'}
              </button>
            ))}
          </div>
        )}
      </div>

      {mine && (
        <p className="mt-2 text-sm text-ink-muted">
          {mine.paysTotal > 0 && <>You pay {fmt(mine.paysTotal)} in total. </>}
          {mine.receivesTotal > 0 && <>You receive {fmt(mine.receivesTotal)} in total. </>}
          {mine.paysTotal === 0 && mine.receivesTotal === 0 && 'You don’t need to pay or receive anything.'}
        </p>
      )}

      <ol className="mt-3 flex flex-col gap-2">
        {shown.map((t) => (
          <li
            key={`${t.from}>${t.to}`}
            className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-surface px-4 py-3 shadow-card ${
              t.from === meId || t.to === meId ? 'border-forest/50' : 'border-line'
            }`}
          >
            <span className="font-medium">{label(t.from)}</span>
            <span className="flex items-center gap-1 text-sm text-ink-muted">
              <ArrowRight className="size-4" aria-hidden="true" />
              <span className="sr-only">pays</span>
            </span>
            <span className="font-medium">{label(t.to)}</span>
            <span className="ml-auto font-serif text-lg tabular-nums">{fmt(t.amount)}</span>
          </li>
        ))}
        {shown.length === 0 && (
          <li className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-ink-muted">You don’t take part in any payment.</li>
        )}
      </ol>

      <p className="mt-3 text-xs text-ink-muted">
        {plan.method === 'exact'
          ? 'Fewest possible payments for these balances (computed exactly).'
          : 'Simplified plan: the group is too large for an exact search, so payments are matched largest-first. It settles everyone exactly, but may use a few more payments than the theoretical minimum.'}{' '}
        {final ? 'Final: the trip is closed, so these figures no longer change.' : 'Preliminary: it updates whenever an expense changes.'} Payments are made
        outside TripSplit.
      </p>
    </div>
  )
}
