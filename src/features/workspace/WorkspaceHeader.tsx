import { Link, NavLink } from 'react-router'
import { ArrowLeft, BarChart3, Map as MapIcon, Plus, ReceiptText, Rows3, Settings, UserPlus, Users } from 'lucide-react'
import { AccountControls } from '@/features/auth/AccountControls'
import { useExpenses } from '@/features/expenses/expensesContext'
import { returnDestination, STATUS_LABEL } from '@/features/trips/display'
import { SyncIndicator } from '@/features/workspace/SyncIndicator'
import { HelpButton } from '@/features/tour/HelpDialog'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { formatDateRange } from '@/lib/format'
import { buttonClass } from '@/ui/buttonStyles'
import { TicketLabel } from '@/ui/TicketLabel'

/** Header actions are icon-only squares on phones so the trip name keeps room. */
const PHONE_ICON = 'max-sm:w-11 max-sm:px-0!'

const VIEWS = [
  { to: '', label: 'Canvas', icon: MapIcon, end: true },
  { to: 'timeline', label: 'Timeline', icon: Rows3, end: false },
  { to: 'expenses', label: 'Expenses', icon: ReceiptText, end: false },
  { to: 'members', label: 'Members', icon: Users, end: false },
  { to: 'analysis', label: 'Analysis', icon: BarChart3, end: false },
] as const

/**
 * Compact workspace header. The five view links are ONE <nav>: a slim tab row
 * under the title on desktop, a fixed bottom tab bar on phones (thumb reach, and
 * no permanent sidebar eating canvas space).
 *
 * On phones the header is two short rows (title + actions, then one truncated
 * summary line) so the canvas keeps almost the whole screen.
 */
export function WorkspaceHeader({ onInvite }: { onInvite: () => void }) {
  const { trip, members, me, isAdmin } = useTripWorkspace()
  const { openForm } = useExpenses()
  const canRecord = trip.status !== 'completed' && me?.status === 'active'
  const active = members.filter((m) => m.status === 'active').length
  const back = returnDestination(trip)
  // "A → B" when the trip returns to where it started, "A → B → C" otherwise.
  const route =
    back === trip.origin_label
      ? `${trip.origin_label} → ${trip.destination_label}`
      : `${trip.origin_label} → ${trip.destination_label} → ${back}`

  return (
    <header className="shrink-0 border-b border-line bg-paper">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 px-3 pt-1.5 pb-1 sm:gap-x-3 sm:px-5 sm:py-2">
        <Link
          to="/trips"
          aria-label="Back to My trips"
          className="inline-flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-md text-sm font-semibold text-forest hover:bg-forest/10 sm:row-span-2 md:w-auto md:px-3"
        >
          <ArrowLeft className="size-5 md:size-4" aria-hidden="true" />
          <span className="hidden md:inline">My trips</span>
        </Link>

        <h1 className="col-start-2 truncate text-lg leading-tight sm:text-xl">{trip.name}</h1>

        <div className="col-start-3 row-start-1 flex shrink-0 items-center justify-end gap-1 sm:row-span-2 sm:gap-1.5">
          {/* Global quick-add: one tap from any view, in the header so it never covers the canvas. */}
          {canRecord && (
            <button type="button" data-tour="add-expense" onClick={() => openForm({ mode: 'create' })} className={buttonClass('primary', 'px-3 ' + PHONE_ICON)}>
              <Plus className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Add expense</span>
              <span className="sr-only sm:hidden">Add expense</span>
            </button>
          )}
          {/* A completed trip can't be joined, so inviting is not offered there. */}
          {trip.status !== 'completed' && (
            <button type="button" data-tour="invite" onClick={onInvite} className={buttonClass(canRecord ? 'secondary' : 'primary', 'px-3 ' + PHONE_ICON)}>
              <UserPlus className="size-4" aria-hidden="true" />
              <span className="hidden lg:inline">Invite friends</span>
              <span className="sr-only lg:hidden">Invite friends</span>
            </button>
          )}
          {isAdmin && (
            <Link to="settings" aria-label="Trip settings" className={buttonClass('secondary', 'px-3 ' + PHONE_ICON)}>
              <Settings className="size-4" aria-hidden="true" />
              <span className="hidden xl:inline">Settings</span>
            </Link>
          )}
          {/* On phones Help sits at the end of the summary line so the trip name keeps its room. */}
          <HelpButton className="max-sm:hidden" />
          <AccountControls compact />
        </div>

        <p className="col-span-2 flex min-w-0 items-center gap-x-3 overflow-hidden whitespace-nowrap text-xs text-ink-muted sm:col-span-1 sm:col-start-2 sm:flex-wrap sm:whitespace-normal sm:text-sm">
          <span className="order-4 truncate text-ink sm:order-1" title={route}>
            {route}
          </span>
          <span className="order-3 shrink-0 sm:order-2">{formatDateRange(trip.start_date, trip.end_date)}</span>
          <span className="order-1 hidden shrink-0 sm:order-3 sm:inline-flex">
            <TicketLabel>{STATUS_LABEL[trip.status]}</TicketLabel>
          </span>
          <span className="order-1 shrink-0 font-semibold text-terracotta-deep sm:hidden">{STATUS_LABEL[trip.status]}</span>
          <span className="order-2 shrink-0 font-medium text-ink sm:order-4">
            {active} {active === 1 ? 'member' : 'members'}
          </span>
          <span className="order-5 shrink-0">
            <SyncIndicator />
          </span>
        </p>
        <HelpButton className="col-start-3 row-start-2 -my-2.5 justify-self-end sm:hidden" />
      </div>

      <nav
        aria-label="Trip views"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:static md:border-t-0 md:bg-transparent md:px-4 md:pb-0"
      >
        {VIEWS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={label}
            to={to}
            data-tour={`tab-${label.toLowerCase()}`}
            end={end}
            className={({ isActive }) =>
              'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-semibold ' +
              'md:min-h-11 md:flex-none md:flex-row md:gap-2 md:rounded-t-md md:px-4 md:text-sm md:border-b-2 ' +
              (isActive
                ? 'text-forest md:border-forest md:bg-forest/5'
                : 'text-ink-muted hover:text-forest md:border-transparent')
            }
          >
            <Icon className="size-5 md:size-4" aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>
    </header>
  )
}
