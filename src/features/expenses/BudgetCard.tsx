import { useContext, useState, type FormEvent } from 'react'
import { budgetSummary, compareEstimate } from '@/domain/ledger'
import { formatMoney, MONEY_ERROR_TEXT, parseMoney, toInputString } from '@/domain/money'
import { RouteContext } from '@/features/route/routeContext'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { errorText } from '@/hooks/useAsyncData'
import { updateTripSettings } from '@/services/trips'
import { Button } from '@/ui/Button'
import { TextField } from '@/ui/TextField'
import { contextOptions } from './expenseMeta'
import { useExpenses } from './expensesContext'

/**
 * Budget and estimates — kept visibly apart from actual money:
 *  (a) trip budget vs total actual spend (if a budget is set);
 *  (b) item estimates vs the actuals LINKED to those items.
 * The two are never added together; neither touches a balance.
 */
export function BudgetCard() {
  const { trip, isAdmin, reload } = useTripWorkspace()
  const route = useContext(RouteContext)
  const model = route?.model ?? null
  const { total, totals } = useExpenses()
  const currency = trip.currency_code
  const fmt = (n: number) => formatMoney(n, currency, { compact: true })

  const options = contextOptions(model)
  const items = model
    ? [
        ...options.stops.map((s) => ({ key: `stop:${s.id}`, name: s.label, est: model.stopById.get(s.id)?.est_cost_minor ?? null, actual: totals.stops.get(s.id)?.total ?? null })),
        ...options.legs.map((l) => ({
          key: `leg:${l.id}`,
          name: l.label,
          est: model.legById.get(l.id)?.est_cost_minor ?? null,
          actual: totals.legs.get(l.id)?.total ?? null,
        })),
      ]
    : []
  const estimated = items.filter((i) => i.est !== null)
  const summary = budgetSummary(trip.budget_minor, estimated.map((i) => i.est), total)
  const linkedActual = estimated.reduce((s, i) => s + (i.actual ?? 0), 0)

  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    let value: number | null = null
    if (text.trim() !== '') {
      const r = parseMoney(text, currency)
      if (!r.ok) {
        setError(MONEY_ERROR_TEXT[r.error])
        return
      }
      value = r.minor
    }
    setSaving(true)
    setError(null)
    try {
      await updateTripSettings(trip.id, trip.version, { budget_minor: value })
      await reload()
      setEditing(false)
    } catch (err) {
      setError(errorText(err))
      await reload()
    } finally {
      setSaving(false)
    }
  }

  const pct = summary.utilisationPct
  return (
    <section aria-labelledby="budget-heading" className="rounded-lg border border-dashed border-line-strong bg-paper-deep/30 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="budget-heading" className="text-xl">
          Budget &amp; estimates
        </h3>
        <p className="text-xs text-ink-muted">Planning figures — they never change what anyone owes.</p>
      </div>

      {editing ? (
        <form onSubmit={save} className="mt-3 flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <TextField label={`Trip budget (${currency})`} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} error={error ?? undefined} hint="Leave empty to remove the budget." />
          </div>
          <Button type="submit" loading={saving}>
            Save
          </Button>
          <Button type="button" variant="ghost" onClick={() => setEditing(false)} disabled={saving}>
            Cancel
          </Button>
        </form>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-sm font-medium">Trip budget vs actual</p>
            {summary.budget === null ? (
              <p className="text-sm text-ink-muted">No budget set.{isAdmin ? '' : ' An admin can add one.'}</p>
            ) : (
              <>
                <p className="mt-1 tabular-nums">
                  <span className="font-semibold">{fmt(summary.actual)}</span> of {fmt(summary.budget)}
                  {pct !== null && <span className="text-ink-muted"> · {pct}% used</span>}
                </p>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
                  <div className={`h-full ${summary.over ? 'bg-danger' : 'bg-forest'}`} style={{ width: `${Math.min(100, pct ?? 100)}%` }} />
                </div>
                <p className={`mt-1 text-sm font-medium ${summary.over ? 'text-danger' : 'text-ink-muted'}`}>
                  {summary.over ? `Over budget by ${fmt(-summary.remaining!)}` : `${fmt(summary.remaining!)} remaining`}
                </p>
              </>
            )}
            {isAdmin && trip.status !== 'completed' && (
              <button
                type="button"
                className="mt-1 min-h-11 text-sm font-semibold text-forest underline underline-offset-2"
                onClick={() => {
                  setText(trip.budget_minor === null ? '' : toInputString(trip.budget_minor, currency))
                  setError(null)
                  setEditing(true)
                }}
              >
                {summary.budget === null ? 'Set a budget' : 'Change budget'}
              </button>
            )}
          </div>
          <div>
            <p className="text-sm font-medium">Estimates vs linked actuals</p>
            {estimated.length === 0 ? (
              <p className="text-sm text-ink-muted">No stop or journey has an estimate yet. Add one from its panel on the canvas.</p>
            ) : (
              <>
                <p className="mt-1 tabular-nums">
                  Estimated <span className="font-semibold italic">{fmt(summary.estimates ?? 0)}</span> across {estimated.length}{' '}
                  {estimated.length === 1 ? 'item' : 'items'} · recorded there {fmt(linkedActual)}
                </p>
                <ul className="mt-1 flex flex-col gap-0.5 text-sm">
                  {estimated.slice(0, 6).map((i) => {
                    const c = compareEstimate(i.est, i.actual)
                    return (
                      <li key={i.key} className="flex justify-between gap-2">
                        <span className="truncate">{i.name}</span>
                        <span className="shrink-0 tabular-nums text-ink-muted">
                          {c.kind === 'no_actual'
                            ? `est. ${fmt(c.estimate)} · nothing recorded`
                            : c.kind === 'below'
                              ? `${fmt(c.difference)} below estimate`
                              : c.kind === 'above'
                                ? `${fmt(c.difference)} above estimate`
                                : c.kind === 'equal'
                                  ? 'on estimate'
                                  : ''}
                        </span>
                      </li>
                    )
                  })}
                  {estimated.length > 6 && <li className="text-ink-muted">and {estimated.length - 6} more…</li>}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
