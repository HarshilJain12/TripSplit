import { Suspense } from 'react'
import { Outlet } from 'react-router'
import { AlertCircle } from 'lucide-react'
import { Button } from '@/ui/Button'
import { EmptyState } from '@/ui/EmptyState'
import { LoadingState } from '@/ui/Spinner'
import { RouteProvider } from './RouteProvider'
import { useRoute } from './routeContext'

/**
 * Layout route for the two views that show the itinerary (Canvas and Timeline):
 * one shared RouteProvider, plus the loading / error states both need.
 */
export default function RouteLayout() {
  return (
    <RouteProvider>
      <RouteGate />
    </RouteProvider>
  )
}

function RouteGate() {
  const route = useRoute()
  if (route.status === 'loading') {
    return <LoadingState label="Opening your journey…" />
  }
  if (route.status === 'error' || !route.model) {
    return (
      <div className="px-4 py-10">
        <EmptyState icon={<AlertCircle className="size-9" />} title="Couldn’t load the journey">
          <p>{route.error ?? 'Something went wrong.'}</p>
          <div className="mt-4">
            <Button onClick={route.retry}>Try again</Button>
          </div>
        </EmptyState>
      </div>
    )
  }
  return (
    <Suspense fallback={<LoadingState label="Opening your journey…" />}>
      <Outlet />
    </Suspense>
  )
}
