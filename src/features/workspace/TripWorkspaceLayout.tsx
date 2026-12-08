import { useMemo, useState, type ReactNode } from 'react'
import { Link, Outlet, useParams } from 'react-router'
import { LockKeyhole } from 'lucide-react'
import { useAuth } from '@/features/auth/useAuth'
import { ExpensesProvider } from '@/features/expenses/ExpensesProvider'
import { RouteProvider } from '@/features/route/RouteProvider'
import { InviteDialog } from '@/features/workspace/InviteDialog'
import { useWorkspaceData } from '@/features/workspace/useWorkspaceData'
import { WorkspaceHeader } from '@/features/workspace/WorkspaceHeader'
import { WorkspaceContext, type WorkspaceContextValue } from '@/features/workspace/workspaceContext'
import { TourProvider } from '@/features/tour/TourProvider'
import { LayoutChoiceDialog } from '@/features/workspace/LayoutChoiceDialog'
import { useLayoutQuestionPending } from '@/lib/canvasOrientation'
import { isUuid } from '@/lib/format'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { buttonClass } from '@/ui/buttonStyles'
import { EmptyState } from '@/ui/EmptyState'
import { LoadingState } from '@/ui/Spinner'

function Centered({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-xl px-4 py-12">{children}</div>
}

function NotAvailable() {
  return (
    <Centered>
      <EmptyState icon={<LockKeyhole className="size-10" />} title="Trip not found">
        <p>This trip doesn’t exist, or you’re not a member of it.</p>
        <Link to="/trips" className={buttonClass('secondary', 'mt-4')}>
          Back to my trips
        </Link>
      </EmptyState>
    </Centered>
  )
}

function Workspace({ tripId }: { tripId: string }) {
  const { user } = useAuth()
  const { data, error, loading, reload, retry } = useWorkspaceData(tripId)
  const [inviteOpen, setInviteOpen] = useState(false)

  const value = useMemo<WorkspaceContextValue | null>(() => {
    if (!data) return null
    const me = data.members.find((m) => m.user_id === user?.id) ?? null
    return {
      trip: data.trip,
      members: data.members,
      me,
      isAdmin: me?.role === 'admin' && me.status === 'active',
      reload,
    }
  }, [data, user?.id, reload])
  const layoutQuestion = useLayoutQuestionPending()

  if (loading) return <LoadingState label="Opening trip…" />
  if (error) {
    return (
      <Centered>
        <div className="flex flex-col items-start gap-3">
          <Alert variant="error" title="We couldn’t open this trip">
            {error}
          </Alert>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={retry}>
              Try again
            </Button>
            <Link to="/trips" className={buttonClass('ghost')}>
              Back to my trips
            </Link>
          </div>
        </div>
      </Centered>
    )
  }
  if (!value) return <NotAvailable />

  return (
    <WorkspaceContext.Provider value={value}>
      {/* One itinerary + one ledger for the whole workspace: every view, panel and the
          header's quick-add read the same live data (no reload when switching views). */}
      <RouteProvider>
        <ExpensesProvider>
          {/* Optional guided tour (first-visit invitation + replay from Help). Navigates and highlights only. */}
          <TourProvider tripId={tripId} userId={user?.id ?? 'anonymous'}>
            <div className="flex h-dvh flex-col">
              <WorkspaceHeader onInvite={() => setInviteOpen(true)} />
              {/* The shell stays mounted while views change; only <Outlet/> swaps. */}
              <main className="min-h-0 flex-1 overflow-auto pb-16 md:pb-0">
                <Outlet />
              </main>
            </div>
          </TourProvider>
          <InviteDialog open={inviteOpen} onClose={() => setInviteOpen(false)} />
          {/* Asked once on phone-sized screens: phone (top to bottom) or computer (left to right) layout. */}
          <LayoutChoiceDialog open={layoutQuestion} />
        </ExpensesProvider>
      </RouteProvider>
    </WorkspaceContext.Provider>
  )
}

/** Route element for /trip/:tripId. Membership is enforced by RLS: non-members get "not found". */
export default function TripWorkspaceLayout() {
  const { tripId } = useParams()
  if (!isUuid(tripId)) return <NotAvailable />
  return <Workspace key={tripId} tripId={tripId} />
}
