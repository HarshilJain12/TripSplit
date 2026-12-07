import { useMemo } from 'react'
import { groupTotal } from '@/domain/ledger'
import { formatMoney, sumMinor } from '@/domain/money'
import type { RouteModel } from '@/domain/route'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { useExpenses } from './expensesContext'

/**
 * What a canvas card / connector shows about money. Actual spend and
 * estimates are separate fields so they are always styled differently; an
 * item with neither shows nothing (never "₹0" or "Free").
 */
export type SpendSummary = {
  actual: string | null
  estimate: string | null
  /** Accessible sentence. */
  label: string
}

/**
 * Spend summaries keyed by stop id, leg id and group id. A collapsed group
 * sums its stops plus the journeys BETWEEN its stops (connectors in / out of
 * the group keep their own figure), so nothing is counted twice.
 */
export function useRouteSpend(model: RouteModel): Map<string, SpendSummary> {
  const { trip } = useTripWorkspace()
  const { totals } = useExpenses()
  const currency = trip.currency_code
  return useMemo(() => {
    const fmt = (n: number) => formatMoney(n, currency, { compact: true })
    const out = new Map<string, SpendSummary>()
    const put = (id: string, actual: number | null, count: number, estimate: number | null) => {
      if (actual === null && estimate === null) return
      const parts = [
        actual !== null ? `${fmt(actual)} spent (${count} ${count === 1 ? 'expense' : 'expenses'})` : null,
        estimate !== null ? `estimated ${fmt(estimate)}` : null,
      ].filter(Boolean)
      out.set(id, { actual: actual !== null ? fmt(actual) : null, estimate: estimate !== null ? fmt(estimate) : null, label: parts.join(', ') })
    }
    for (const s of model.stops) {
      const t = totals.stops.get(s.id)
      put(s.id, t?.total ?? null, t?.count ?? 0, s.est_cost_minor ?? null)
    }
    for (const l of model.legById.values()) {
      const t = totals.legs.get(l.id)
      put(l.id, t?.total ?? null, t?.count ?? 0, l.est_cost_minor ?? null)
    }
    for (const [groupId, stops] of model.groupStops) {
      const ids = new Set(stops.map((s) => s.id))
      const internal = [...model.legById.values()].filter((l) => ids.has(l.from_stop_id) && ids.has(l.to_stop_id))
      const t = groupTotal(totals, [...ids], internal.map((l) => l.id))
      const ests = [...stops.map((s) => s.est_cost_minor ?? null), ...internal.map((l) => l.est_cost_minor ?? null)].filter((x): x is number => x !== null)
      put(groupId, t?.total ?? null, t?.count ?? 0, ests.length ? sumMinor(ests) : null)
    }
    return out
  }, [model, totals, currency])
}
