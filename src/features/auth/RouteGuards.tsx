import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth/useAuth'
import { safeNext } from '@/features/auth/redirect'
import { LoadingState } from '@/ui/Spinner'

/** Only signed-in users pass; everyone else is sent to /login and returned afterwards. */
export function ProtectedRoute() {
  const { session, loading } = useAuth()
  const location = useLocation()

  if (loading) return <LoadingState label="Checking your session…" />
  if (!session) {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?next=${next}`} replace />
  }
  return <Outlet />
}

/** /login and /signup: signed-in users are bounced to where they were headed. */
export function GuestOnlyRoute() {
  const { session, loading } = useAuth()
  const [params] = useSearchParams()

  if (loading) return <LoadingState label="Checking your session…" />
  if (session) return <Navigate to={safeNext(params.get('next'))} replace />
  return <Outlet />
}
