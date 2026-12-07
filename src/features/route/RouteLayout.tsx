import { Suspense } from 'react'
import { Outlet } from 'react-router'
import { AlertCircle } from 'lucide-react'
import { Button } from '@/ui/Button'
import { EmptyState } from '@/ui/EmptyState'
import { LoadingState } from '@/ui/Spinner'
import { useRoute } from './routeContext'

/**
 * Layout route for the views that need the itinerary (Canvas, Timeline,
 * Members, Expenses): the loading / error states they share. The
 * RouteProvider itself lives in the workspace shell (one per trip).
 */
export default function RouteLayout() {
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
