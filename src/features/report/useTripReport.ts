import { useMemo } from 'react'
import { budgetSummary } from '@/domain/ledger'
import { categoryBreakdown, dailySpend, estimateScopes, journeyOutline, stopScope, tripRecap, type EstimateItem } from '@/domain/report'
import { settle, SettlementError, type SettlementPlan } from '@/domain/settlement'
import { useExpenses } from '@/features/expenses/expensesContext'
import { useRoute } from '@/features/route/routeContext'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'

/**
 * Everything the trip report shows, derived in domain/ from the STORED ledger
 * (expenses + allocations) and the itinerary. The UI only renders it.
 * Estimates feed `estimates` and nothing else.
 */
export function useTripReport() {
  const { trip, members } = useTripWorkspace()
  const ledger = useExpenses()
  const { model } = useRoute()

  return useMemo(() => {
    const tz = trip.timezone
    const dates = { startDate: trip.start_date, endDate: trip.end_date, tz }

    // Deterministic tie-break order for settlement: (joined_at, id).
    const order = new Map(
      [...members]
        .sort((a, b) => (a.joined_at < b.joined_at ? -1 : a.joined_at > b.joined_at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map((m, i) => [m.id, i]),
    )
    const balances = [...ledger.balances].sort((a, b) => (order.get(a.memberId) ?? 1e9) - (order.get(b.memberId) ?? 1e9))

    let plan: SettlementPlan | null = null
    let planError: string | null = null
    try {
      plan = settle(balances.map((b) => ({ memberId: b.memberId, net: b.net })))
    } catch (e) {
      planError =
        e instanceof SettlementError
          ? 'The balances don’t add up to zero, so no settlement plan can be made. Reload the page.'
          : 'The settlement plan could not be computed.'
    }

    const items: EstimateItem[] = model
      ? [
          ...model.stops.map((s) => ({
            scope: stopScope(s),
            estimate: s.est_cost_minor ?? null,
            actual: ledger.totals.stops.get(s.id)?.total ?? null,
          })),
          ...[...model.legById.values()].map((l) => ({
            scope: 'journeys' as const,
            estimate: l.est_cost_minor ?? null,
            actual: ledger.totals.legs.get(l.id)?.total ?? null,
          })),
        ]
      : []

    return {
      total: ledger.total,
      count: ledger.expenses.length,
      balances,
      plan,
      planError,
      categories: categoryBreakdown(ledger.expenses),
      days: dailySpend(ledger.expenses, dates),
      budget: budgetSummary(trip.budget_minor, [], ledger.total),
      estimates: estimateScopes(items),
      recap: model
        ? tripRecap(model, {
            ...dates,
            startedAt: trip.started_at,
            closedAt: trip.closed_at,
          })
        : null,
      outline: model ? journeyOutline(model) : [],
    }
  }, [trip, members, ledger.balances, ledger.expenses, ledger.total, ledger.totals, model])
}

export type TripReport = ReturnType<typeof useTripReport>
