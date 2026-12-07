import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { compareEstimate } from '@/domain/ledger'
import { formatMoney, MONEY_ERROR_TEXT, parseMoney, toInputString } from '@/domain/money'
import type { Leg, Stop } from '@/domain/route'
import { useRoute } from '@/features/route/routeContext'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { ExpenseRows } from './ExpenseList'
import { useExpenses } from './expensesContext'

type Props = { kind: 'stop'; item: Stop; editable: boolean } | { kind: 'leg'; item: Leg; editable: boolean }

/**
 * The Expenses section of a stop / journey panel: actual spend recorded here
 * (from the unified ledger), the item's ESTIMATE (planning only, styled apart),
 * and "Add expense" pre-linked to this item. Uses the real stop / leg id.
 */
export function ContextExpenses({ kind, item, editable }: Props) {
  const { trip, me } = useTripWorkspace()
  const route = useRoute()
  const ledger = useExpenses()
  const currency = trip.currency_code
  const fmt = (n: number) => formatMoney(n, currency, { compact: true })
  const mine = ledger.expenses.filter((e) => (kind === 'stop' ? e.stop_id === item.id : e.leg_id === item.id))
  const actual = (kind === 'stop' ? ledger.totals.stops : ledger.totals.legs).get(item.id) ?? null
  const estimate = item.est_cost_minor ?? null
  const cmp = compareEstimate(estimate, actual?.total ?? null)
  const canAdd = trip.status !== 'completed' && me?.status === 'active'
  const label = kind === 'stop' ? 'stop' : 'journey'

  const [editingEst, setEditingEst] = useState(false)
  const [estText, setEstText] = useState('')
  const [estError, setEstError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function saveEstimate(e: FormEvent) {
    e.preventDefault()
    let value: number | null = null
    if (estText.trim() !== '') {
      const r = parseMoney(estText, currency, { allowZero: true })
      if (!r.ok) {
        setEstError(MONEY_ERROR_TEXT[r.error])
        return
      }
      value = r.minor
    }
    setSaving(true)
    setEstError(null)
    const changes = { est_cost_minor: value }
    const expected = { est_cost_minor: estimate }
    const res = kind === 'stop' ? await route.updateStop(item, changes, expected) : await route.updateLeg(item, changes, expected)
    setSaving(false)
    if (res.ok) setEditingEst(false)
    else setEstError(res.error)
  }

  const add = (prefill?: number) =>
    ledger.openForm({ mode: 'create', context: { kind, id: item.id }, prefillAmountMinor: prefill ?? null, ...(kind === 'leg' ? { category: 'transport' as const } : {}) })

  return (
    <section aria-labelledby={`exp-${item.id}`} className="flex flex-col gap-3 border-t border-line pt-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 id={`exp-${item.id}`} className="text-base">
          Expenses
        </h3>
        {actual ? (
          <p className="font-semibold tabular-nums">
            {fmt(actual.total)} <span className="text-sm font-normal text-ink-muted">· {actual.count} recorded</span>
          </p>
        ) : (
          <p className="text-sm text-ink-muted">Nothing recorded</p>
        )}
      </div>

      {/* Estimate: planning only, visibly different from money that was spent. */}
      <div className="rounded-md border border-dashed border-line-strong bg-paper-deep/30 p-3 text-sm">
        {editingEst ? (
          <form onSubmit={saveEstimate} className="flex flex-col gap-2">
            <label className="flex flex-col gap-1">
              <span className="font-medium">Estimated cost ({currency})</span>
              <input
                inputMode="decimal"
                className="min-h-11 rounded-md border border-line-strong bg-surface px-3"
                value={estText}
                onChange={(e) => setEstText(e.target.value)}
                aria-invalid={!!estError}
                placeholder="Leave empty for no estimate"
              />
            </label>
            {estError && <p className="font-medium text-danger">{estError}</p>}
            <div className="flex gap-2">
              <Button type="submit" loading={saving}>
                Save estimate
              </Button>
              <Button type="button" variant="ghost" onClick={() => setEditingEst(false)} disabled={saving}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>
              {estimate === null ? (
                <span className="text-ink-muted">No estimate</span>
              ) : (
                <>
                  <span className="italic">Estimated {fmt(estimate)}</span>
                  {cmp.kind === 'below' && <span className="text-forest"> · {fmt(cmp.difference)} below estimate</span>}
                  {cmp.kind === 'above' && <span className="text-terracotta-deep"> · {fmt(cmp.difference)} above estimate</span>}
                  {cmp.kind === 'equal' && <span className="text-ink-muted"> · on estimate</span>}
                </>
              )}
            </p>
            {editable && (
              <button
                type="button"
                className="min-h-11 font-semibold text-forest underline underline-offset-2"
                onClick={() => {
                  setEstText(estimate === null ? '' : toInputString(estimate, currency))
                  setEstError(null)
                  setEditingEst(true)
                }}
              >
                {estimate === null ? 'Add estimate' : 'Change'}
              </button>
            )}
          </div>
        )}
        <p className="mt-1 text-xs text-ink-muted">An estimate never changes totals or what anyone owes.</p>
      </div>

      {mine.length > 0 && <ExpenseRows expenses={mine} showContext={false} />}

      {canAdd && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => add()}>
            <Plus className="size-4" aria-hidden="true" /> Add expense to this {label}
          </Button>
          {estimate !== null && estimate > 0 && !actual && (
            <Button type="button" variant="ghost" onClick={() => add(estimate)}>
              Record the estimate as an actual expense…
            </Button>
          )}
        </div>
      )}
      {ledger.status === 'error' && <Alert variant="error">Expenses couldn’t be loaded. {ledger.error}</Alert>}
    </section>
  )
}
