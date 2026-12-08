import { useState, type ReactNode } from 'react'
import { AlertCircle, Lock, LockOpen } from 'lucide-react'
import { formatMoney } from '@/domain/money'
import { formatBp, shareBp, type EstimateScope } from '@/domain/report'
import { modeLabel, SECTION_LABEL } from '@/domain/transport'
import { formatPoint } from '@/domain/timing'
import { useExpenses } from '@/features/expenses/expensesContext'
import { CategoryDonut, DayBars, PaidConsumedBars } from '@/features/report/charts'
import { SettlementPlanCard } from '@/features/report/SettlementPlanCard'
import { CloseTripDialog, ReopenTripDialog } from '@/features/report/TripClosureDialogs'
import { useTripReport } from '@/features/report/useTripReport'
import { ModeIcon } from '@/features/route/icons'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { ViewFrame } from '@/features/workspace/views/ViewFrame'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { EmptyState } from '@/ui/EmptyState'
import { LoadingState } from '@/ui/Spinner'

const SCOPE_LABEL: Record<EstimateScope, string> = {
  journeys: 'Journeys',
  stays: 'Stays',
  places: 'Places & activities',
}

function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-lg border border-line bg-surface p-4 shadow-card sm:p-5">
      <h3 id={id} className="text-xl">
        {title}
      </h3>
      {intro && <p className="text-sm text-ink-muted">{intro}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">{label}</p>
      <p className="break-words font-serif text-2xl tabular-nums">{value}</p>
      {note && <p className="text-xs text-ink-muted">{note}</p>}
    </div>
  )
}

/**
 * The trip report (PROJECT_PLAN §18). While the trip is open every figure is
 * PRELIMINARY and live; once an admin closes it, the ledger is frozen by the
 * database and the same figures are FINAL. Everything is derived from the
 * stored expenses and allocations; estimates appear only in their own section.
 */
export default function AnalysisView() {
  const { trip, members, me, isAdmin } = useTripWorkspace()
  const ledger = useExpenses()
  const report = useTripReport()
  const [dialog, setDialog] = useState<'close' | 'reopen' | null>(null)
  const currency = trip.currency_code
  const fmt = (n: number) => formatMoney(n, currency, { compact: true })
  const final = trip.status === 'completed'
  const nameOf = (id: string) => members.find((m) => m.id === id)?.displayName ?? 'Former member'

  if (ledger.status === 'loading') return <LoadingState label="Adding everything up…" />
  if (ledger.status === 'error') {
    return (
      <div className="px-4 py-10">
        <EmptyState icon={<AlertCircle className="size-9" />} title="Couldn’t load the report">
          <p>{ledger.error ?? 'Something went wrong.'}</p>
          <div className="mt-4">
            <Button onClick={ledger.retry}>Try again</Button>
          </div>
        </EmptyState>
      </div>
    )
  }

  const closedWhen = trip.closed_at ? formatPoint({ iso: trip.closed_at, tbd: false }, trip.timezone) : null
  const closedBy = trip.closed_by ? nameOf(trip.closed_by) : null
  const b = report.budget
  const empty = report.count === 0
  const rec = report.recap

  return (
    <ViewFrame chapter="Trip report · the final tally" title="The Journey, in Numbers." intro="What the trip cost, who paid what, and who pays whom to settle up.">
      {/* Final / preliminary */}
      <div
        className={`flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between ${
          final ? 'border-forest/40 bg-success-soft' : 'border-mustard/60 bg-info-soft'
        }`}
      >
        <div className="flex items-start gap-3">
          {final ? (
            <Lock className="mt-0.5 size-5 shrink-0 text-forest-deep" aria-hidden="true" />
          ) : (
            <LockOpen className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          )}
          <div>
            <p className="font-semibold">{final ? 'Final report' : 'Preliminary report'}</p>
            <p className="text-sm">
              {final
                ? `The trip was closed${closedWhen ? ` on ${closedWhen}` : ''}${closedBy ? ` by ${closedBy}` : ''}. Expenses are locked, so these figures no longer change.`
                : 'The trip is still open: figures update live as expenses are added or changed.'}
              {!isAdmin && !final && ' An admin closes the trip when everything is recorded.'}
            </p>
          </div>
        </div>
        {isAdmin && (
          <Button variant={final ? 'secondary' : 'primary'} className="shrink-0" onClick={() => setDialog(final ? 'reopen' : 'close')}>
            {final ? 'Reopen trip' : 'Close trip'}
          </Button>
        )}
      </div>

      {!ledger.check.ok && (
        <div className="mt-4">
          <Alert variant="error" title="The ledger doesn’t add up">
            Paid and consumed totals differ. Reload the page; if it persists, the data needs attention.
          </Alert>
        </div>
      )}

      <div className="mt-6 flex flex-col gap-6">
        {/* Overview */}
        <section
          aria-label="Financial overview"
          className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-surface p-4 shadow-card sm:grid-cols-4 sm:p-5"
        >
          <Stat label="Total spent" value={fmt(report.total)} note={`${report.count} ${report.count === 1 ? 'expense' : 'expenses'}`} />
          <Stat label="Budget" value={b.budget === null ? '—' : fmt(b.budget)} note={b.budget === null ? 'Not set' : undefined} />
          <Stat
            label={b.over ? 'Over budget' : 'Remaining'}
            value={b.remaining === null ? '—' : <span className={b.over ? 'text-danger' : ''}>{fmt(Math.abs(b.remaining))}</span>}
          />
          <Stat label="Budget used" value={b.utilisationPct === null ? '—' : `${b.utilisationPct}%`} />
          {b.utilisationPct !== null && (
            <div className="col-span-2 sm:col-span-4" aria-hidden="true">
              <div className="h-2 overflow-hidden rounded-full bg-line">
                <div className={`h-full ${b.over ? 'bg-danger' : 'bg-forest'}`} style={{ width: `${Math.min(100, b.utilisationPct)}%` }} />
              </div>
            </div>
          )}
        </section>

        <Section id="settle-heading" title="Settle up" intro="The fewest payments that bring everyone’s balance to exactly zero.">
          <SettlementPlanCard plan={report.plan} error={report.planError} currency={currency} meId={me?.id ?? null} nameOf={nameOf} final={final} />
        </Section>

        <Section id="members-heading" title="Paid vs share" intro="What each person paid, and what their share of the expenses was. Paid − share = balance.">
          {empty ? (
            <p className="text-sm text-ink-muted">No expenses yet.</p>
          ) : (
            <PaidConsumedBars
              currency={currency}
              rows={report.balances.map((x) => ({
                memberId: x.memberId,
                name: x.memberId === me?.id ? `${nameOf(x.memberId)} (you)` : nameOf(x.memberId),
                paid: x.paid,
                consumed: x.consumed,
                net: x.net,
              }))}
            />
          )}
        </Section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Section id="cat-heading" title="By category">
            {empty ? (
              <p className="text-sm text-ink-muted">No expenses yet.</p>
            ) : (
              <CategoryDonut rows={report.categories.rows} total={report.categories.total} currency={currency} />
            )}
          </Section>
          <Section id="day-heading" title="Day by day" intro="By the day each expense was paid (trip time zone). Advance bookings sit in “Before”.">
            {empty ? <p className="text-sm text-ink-muted">No expenses yet.</p> : <DayBars buckets={report.days.buckets} currency={currency} />}
          </Section>
        </div>

        <Section
          id="est-heading"
          title="Estimated vs actual"
          intro="Estimates are planning figures. They’re compared only with the expenses linked to the same stop or journey, and never change what anyone owes."
        >
          {report.estimates.length === 0 ? (
            <p className="text-sm text-ink-muted">No stop or journey has an estimate.</p>
          ) : (
            <table className="w-full text-sm">
              <caption className="sr-only">Estimates compared with linked actual expenses</caption>
              <thead className="text-left text-xs uppercase tracking-wide text-ink-muted">
                <tr>
                  <th scope="col" className="py-1 font-medium">
                    Items
                  </th>
                  <th scope="col" className="py-1 text-right font-medium">
                    Estimated
                  </th>
                  <th scope="col" className="py-1 text-right font-medium">
                    Actual
                  </th>
                  <th scope="col" className="hidden py-1 text-right font-medium sm:table-cell">
                    Of estimate
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {report.estimates.map((r) => (
                  <tr key={r.scope}>
                    <th scope="row" className="py-2 text-left font-normal">
                      {SCOPE_LABEL[r.scope]} <span className="text-xs text-ink-muted">· {r.items}</span>
                      {r.withoutActual > 0 && <span className="block text-xs text-ink-muted">{r.withoutActual} with no expense recorded yet</span>}
                    </th>
                    <td className="py-2 text-right tabular-nums">{fmt(r.estimated)}</td>
                    <td className="py-2 text-right tabular-nums">{fmt(r.linkedActual)}</td>
                    <td className="hidden py-2 text-right tabular-nums sm:table-cell">{formatBp(shareBp(r.linkedActual, r.estimated))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>

        {rec && (
          <Section id="recap-heading" title="Travel recap" intro="From the itinerary. Transport modes are what was planned, not a record of travel.">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label="Planned days" value={rec.plannedDays} note={rec.actualDays !== null ? `${rec.actualDays} ${rec.actualDays === 1 ? 'day' : 'days'} from start to close` : undefined} />
              <Stat label="Stops" value={rec.stops} note={`${rec.completedStops} done · ${rec.skippedStops} skipped`} />
              <Stat label="Activities" value={rec.activities} note={`${rec.completedActivities} done`} />
              <Stat label="Location groups" value={rec.groups} />
            </dl>
            {(rec.plannedModes.length > 0 || rec.undecidedLegs > 0) && (
              <ul className="mt-4 flex flex-wrap gap-2 text-sm">
                {rec.plannedModes.map((m) => (
                  <li key={m.mode} className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1">
                    <ModeIcon mode={m.mode} /> {modeLabel(m.mode)} · {m.legs}
                  </li>
                ))}
                {rec.undecidedLegs > 0 && (
                  <li className="rounded-full border border-dashed border-line-strong px-3 py-1 text-ink-muted">Not decided · {rec.undecidedLegs}</li>
                )}
              </ul>
            )}

            <h4 className="mt-6 font-serif text-lg">The journey</h4>
            <ol className="mt-2 flex flex-col gap-4">
              {report.outline.map((ch) => (
                <li key={ch.section}>
                  <p className="chapter text-xs">
                    {SECTION_LABEL[ch.section].chapter} · {SECTION_LABEL[ch.section].title}
                  </p>
                  <ol className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-2">
                    {ch.steps.map((s, i) => (
                      <li key={`${s.label}-${i}`} className="flex items-center gap-1">
                        <span
                          className={`rounded-md border px-2.5 py-1 text-sm ${s.kind === 'group' ? 'border-forest/40 bg-forest/5' : 'border-line bg-paper'}`}
                        >
                          {s.label}
                          {s.kind === 'group' && <span className="text-xs text-ink-muted"> · {s.size} stops</span>}
                        </span>
                        {s.modeToNext && (
                          <span className="flex items-center px-1 text-ink-muted" title={modeLabel(s.modeToNext)}>
                            <ModeIcon mode={s.modeToNext} className="size-3.5" />
                            <span className="sr-only">then by {modeLabel(s.modeToNext)} to</span>
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                </li>
              ))}
            </ol>
          </Section>
        )}
      </div>

      <CloseTripDialog open={dialog === 'close'} onClose={() => setDialog(null)} />
      <ReopenTripDialog open={dialog === 'reopen'} onClose={() => setDialog(null)} />
    </ViewFrame>
  )
}
