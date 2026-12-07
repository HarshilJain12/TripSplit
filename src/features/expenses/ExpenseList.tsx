import { useContext } from 'react'
import { Link2, Pencil } from 'lucide-react'
import { formatMoney } from '@/domain/money'
import { formatPoint } from '@/domain/timing'
import { RouteContext } from '@/features/route/routeContext'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import type { Expense } from '@/services/expenses'
import { CategoryIcon } from './CategoryIcon'
import { categoryMeta, contextDisplay } from './expenseMeta'
import { useExpenses } from './expensesContext'

/** One ledger row: icon, title, amount, payer, date, beneficiaries, where it belongs, advance badge. */
export function ExpenseRowItem({ expense: e, showContext = true }: { expense: Expense; showContext?: boolean }) {
  const { trip, members } = useTripWorkspace()
  const route = useContext(RouteContext)
  const { openForm, canModify } = useExpenses()
  const payer = members.find((m) => m.id === e.paid_by)?.displayName ?? 'Former member'
  const ctx = contextDisplay(e, route?.model ?? null)
  const n = e.allocations.length
  const editable = canModify(e)
  return (
    <li>
      <button
        type="button"
        onClick={() => openForm({ mode: 'edit', expense: e })}
        className="flex w-full min-h-14 items-start gap-3 px-3 py-2.5 text-left hover:bg-paper-deep/60 focus-visible:bg-paper-deep/60"
        aria-label={`${e.title}, ${formatMoney(e.amount_minor, trip.currency_code)}, paid by ${payer}. ${editable ? 'Edit' : 'View details'}`}
      >
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md bg-forest/10 text-forest" title={categoryMeta(e.category).label}>
          <CategoryIcon category={e.category} className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="break-words font-semibold">{e.title}</span>
            {e.classification === 'fixed_advance' && (
              <span className="rounded-sm border border-mustard px-1.5 text-xs font-semibold text-mustard-deep">Advance</span>
            )}
            {e.override_by && <span className="rounded-sm border border-terracotta/60 px-1.5 text-xs font-semibold text-terracotta-deep">Admin override</span>}
          </span>
          <span className="block text-sm text-ink-muted">
            {payer} paid · for {n === members.length ? `everyone (${n})` : `${n} ${n === 1 ? 'person' : 'people'}`} · {formatPoint({ iso: e.occurred_at, tbd: false }, trip.timezone)}
          </span>
          {showContext && ctx.kind !== 'general' && (
            <span className={`mt-0.5 flex items-center gap-1 text-xs ${ctx.removed ? 'italic text-ink-muted' : 'text-forest'}`}>
              <Link2 className="size-3" aria-hidden="true" />
              {ctx.text}
            </span>
          )}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="font-semibold tabular-nums">{formatMoney(e.amount_minor, trip.currency_code)}</span>
          {editable && <Pencil className="size-3.5 text-ink-muted" aria-hidden="true" />}
        </span>
      </button>
    </li>
  )
}

export function ExpenseRows({ expenses, showContext = true }: { expenses: readonly Expense[]; showContext?: boolean }) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
      {expenses.map((e) => (
        <ExpenseRowItem key={e.id} expense={e} showContext={showContext} />
      ))}
    </ul>
  )
}
