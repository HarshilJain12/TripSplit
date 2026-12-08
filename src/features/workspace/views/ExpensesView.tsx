import { useMemo, useState } from 'react'
import { AlertCircle, Plus, ReceiptText, Search, X } from 'lucide-react'
import { formatMoney, sumMinor } from '@/domain/money'
import { dayHeading } from '@/domain/timing'
import { dayKeyInZone } from '@/domain/zonedTime'
import { BudgetCard } from '@/features/expenses/BudgetCard'
import { ExpenseRows } from '@/features/expenses/ExpenseList'
import { CATEGORIES } from '@/features/expenses/expenseMeta'
import { useExpenses } from '@/features/expenses/expensesContext'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { ViewFrame } from '@/features/workspace/views/ViewFrame'
import type { ExpenseCategory } from '@/types/database'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { EmptyState } from '@/ui/EmptyState'
import { LoadingState } from '@/ui/Spinner'

type Filters = {
  q: string
  category: '' | ExpenseCategory
  payer: string
  day: string
  context: '' | 'general' | 'stop' | 'leg'
  kind: '' | 'regular' | 'fixed_advance'
}
const NO_FILTERS: Filters = { q: '', category: '', payer: '', day: '', context: '', kind: '' }

const selectClass = 'min-h-11 rounded-md border border-line-strong bg-surface px-2 text-sm'

function NetText({ net, currency, you, compact }: { net: number; currency: string; you: boolean; compact?: boolean }) {
  if (net === 0) return <span className="text-ink-muted">Settled</span>
  const amount = formatMoney(Math.abs(net), currency, { compact })
  return net > 0 ? (
    <span className="font-semibold text-forest">{you ? `You’re owed ${amount}` : `Is owed ${amount}`}</span>
  ) : (
    <span className="font-semibold text-terracotta-deep">{you ? `You owe ${amount}` : `Owes ${amount}`}</span>
  )
}

export default function ExpensesView() {
  const { trip, members, me } = useTripWorkspace()
  const ledger = useExpenses()
  const currency = trip.currency_code
  const tz = trip.timezone
  const [f, setF] = useState<Filters>(NO_FILTERS)
  const canAdd = trip.status !== 'completed' && me?.status === 'active'

  const days = useMemo(() => [...new Set(ledger.expenses.map((e) => dayKeyInZone(e.occurred_at, tz)))].sort(), [ledger.expenses, tz])
  const shown = useMemo(() => {
    const q = f.q.trim().toLowerCase()
    return ledger.expenses.filter(
      (e) =>
        (!q || e.title.toLowerCase().includes(q)) &&
        (!f.category || e.category === f.category) &&
        (!f.payer || e.paid_by === f.payer) &&
        (!f.day || dayKeyInZone(e.occurred_at, tz) === f.day) &&
        (!f.kind || e.classification === f.kind) &&
        (!f.context || (f.context === 'general' ? !e.stop_id && !e.leg_id : f.context === 'stop' ? !!e.stop_id : !!e.leg_id)),
    )
  }, [ledger.expenses, f, tz])
  const filtered = JSON.stringify(f) !== JSON.stringify(NO_FILTERS)

  if (ledger.status === 'loading') return <LoadingState label="Opening the ledger…" />
  if (ledger.status === 'error') {
    return (
      <div className="px-4 py-10">
        <EmptyState icon={<AlertCircle className="size-9" />} title="Couldn’t load the expenses">
          <p>{ledger.error ?? 'Something went wrong.'}</p>
          <div className="mt-4">
            <Button onClick={ledger.retry}>Try again</Button>
          </div>
        </EmptyState>
      </div>
    )
  }

  const mine = ledger.balances.find((b) => b.memberId === me?.id)
  const nameOf = (id: string) => members.find((m) => m.id === id)?.displayName ?? 'Former member'
  const add = () => ledger.openForm({ mode: 'create' })

  return (
    <ViewFrame chapter="The shared purse" title="Expenses" aside="the expenditure journal" intro={`One ledger for everyone, in ${currency}. Amounts are exact to the ${currency === 'JPY' || currency === 'KRW' ? 'unit' : 'paisa / cent'}.`}>
      {!ledger.check.ok && (
        <Alert variant="error" title="The ledger doesn’t add up">
          Paid and consumed totals differ. Reload the page; if it persists, the data needs attention.
        </Alert>
      )}

      {/* Summary */}
      <section aria-label="Summary" className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-line bg-surface p-4 shadow-card sm:col-span-1">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">Total spent</p>
          <p className="font-serif text-3xl tabular-nums">{formatMoney(ledger.total, currency, { compact: true })}</p>
          <p className="text-xs text-ink-muted">
            {ledger.expenses.length} {ledger.expenses.length === 1 ? 'expense' : 'expenses'}
          </p>
        </div>
        {mine && (
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-line bg-surface p-4 shadow-card sm:col-span-3 sm:grid-cols-3">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">You paid</p>
              <p className="break-words text-xl tabular-nums">{formatMoney(mine.paid, currency, { compact: true })}</p>
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">Your share</p>
              <p className="break-words text-xl tabular-nums">{formatMoney(mine.consumed, currency, { compact: true })}</p>
            </div>
            <div className="col-span-2 min-w-0 border-t border-line pt-3 sm:col-span-1 sm:border-t-0 sm:pt-0">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">Your balance</p>
              <p className="text-base tabular-nums">
                <NetText net={mine.net} currency={currency} you compact />
              </p>
            </div>
          </div>
        )}
      </section>

      {canAdd && (
        <div className="mt-4">
          <Button onClick={add}>
            <Plus className="size-4" aria-hidden="true" /> Add expense
          </Button>
        </div>
      )}

      {/* Balances */}
      <section aria-labelledby="balances-heading" className="mt-8">
        <h3 id="balances-heading" className="text-xl">
          Member balances
        </h3>
        <p className="text-sm text-ink-muted">Paid − share = balance. Positive means the group owes them. Who pays whom is in the trip report (Analysis).</p>
        {/* Phones: one row per person, balance first (a 4-column table would hide it off-screen). */}
        <ul className="mt-2 divide-y divide-line rounded-lg border border-line bg-surface text-sm sm:hidden">
          {ledger.balances.map((b) => {
            const m = members.find((x) => x.id === b.memberId)
            return (
              <li key={b.memberId} className="px-3 py-2">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-medium">
                    {nameOf(b.memberId)}
                    {b.memberId === me?.id && <span className="font-normal text-ink-muted"> (you)</span>}
                  </span>
                  <span className="tabular-nums">
                    <NetText net={b.net} currency={currency} you={false} />
                  </span>
                </p>
                <p className="text-xs tabular-nums text-ink-muted">
                  Paid {formatMoney(b.paid, currency)} · share {formatMoney(b.consumed, currency)}
                  {m?.status === 'left' && ' · no longer editing'}
                </p>
              </li>
            )
          })}
        </ul>
        <div className="mt-2 hidden overflow-x-auto rounded-lg border border-line bg-surface sm:block">
          <table className="w-full min-w-[30rem] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                <th scope="col" className="px-3 py-2 font-medium">
                  Member
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Paid
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Share
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Balance
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ledger.balances.map((b) => {
                const m = members.find((x) => x.id === b.memberId)
                return (
                  <tr key={b.memberId}>
                    <th scope="row" className="px-3 py-2 text-left font-medium">
                      {nameOf(b.memberId)}
                      {b.memberId === me?.id && <span className="font-normal text-ink-muted"> (you)</span>}
                      {m?.status === 'left' && <span className="font-normal text-ink-muted"> · no longer editing</span>}
                    </th>
                    <td className="px-3 py-2 text-right tabular-nums">{formatMoney(b.paid, currency)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatMoney(b.consumed, currency)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      <NetText net={b.net} currency={currency} you={false} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mt-8">
        <BudgetCard />
      </div>

      {/* History */}
      <section aria-labelledby="history-heading" className="mt-8">
        <h3 id="history-heading" className="text-xl">
          History
        </h3>
        {ledger.expenses.length === 0 ? (
          <div className="mt-3">
            <EmptyState icon={<ReceiptText className="size-10" />} title="No expenses yet">
              <p>Record what someone paid for the group — a dinner, tickets, the hotel. Each one can belong to a stop or journey, or to the trip in general.</p>
              {canAdd && (
                <div className="mt-4">
                  <Button onClick={add}>
                    <Plus className="size-4" aria-hidden="true" /> Add the first expense
                  </Button>
                </div>
              )}
            </EmptyState>
          </div>
        ) : (
          <>
            <div className="mt-2 flex flex-col gap-2" role="search" aria-label="Filter expenses">
              <label className="relative">
                <span className="sr-only">Search by title</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
                <input
                  type="search"
                  value={f.q}
                  onChange={(e) => setF({ ...f, q: e.target.value })}
                  placeholder="Search titles"
                  className="min-h-11 w-full rounded-md border border-line-strong bg-surface pl-9 pr-3"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <select aria-label="Category" className={selectClass} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as Filters['category'] })}>
                  <option value="">All categories</option>
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <select aria-label="Paid by" className={selectClass} value={f.payer} onChange={(e) => setF({ ...f, payer: e.target.value })}>
                  <option value="">Anyone paid</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
                <select aria-label="Day" className={selectClass} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })}>
                  <option value="">Every day</option>
                  {days.map((d) => (
                    <option key={d} value={d}>
                      {dayHeading(d, trip.start_date, trip.end_date)}
                    </option>
                  ))}
                </select>
                <select aria-label="Belongs to" className={selectClass} value={f.context} onChange={(e) => setF({ ...f, context: e.target.value as Filters['context'] })}>
                  <option value="">Anywhere</option>
                  <option value="general">General only</option>
                  <option value="stop">On stops</option>
                  <option value="leg">On journeys</option>
                </select>
                <select aria-label="Kind" className={selectClass} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Filters['kind'] })}>
                  <option value="">Regular &amp; advance</option>
                  <option value="regular">Regular</option>
                  <option value="fixed_advance">Advance only</option>
                </select>
                {filtered && (
                  <Button variant="ghost" onClick={() => setF(NO_FILTERS)}>
                    <X className="size-4" aria-hidden="true" /> Clear
                  </Button>
                )}
              </div>
            </div>
            <p className="mt-3 text-sm text-ink-muted" aria-live="polite">
              {filtered
                ? `Showing ${shown.length} of ${ledger.expenses.length} · ${formatMoney(sumMinor(shown.map((e) => e.amount_minor)), currency)}`
                : 'Newest first. Tap an expense to see or edit it.'}
            </p>
            <div className="mt-2">
              {shown.length > 0 ? <ExpenseRows expenses={shown} /> : <p className="rounded-lg border border-dashed border-line-strong p-6 text-center text-ink-muted">No expenses match these filters.</p>}
            </div>
          </>
        )}
      </section>
    </ViewFrame>
  )
}
