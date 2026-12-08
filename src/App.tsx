import { lazy } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { GuestOnlyRoute, ProtectedRoute } from '@/features/auth/RouteGuards'
import RouteLayout from '@/features/route/RouteLayout'
import TripWorkspaceLayout from '@/features/workspace/TripWorkspaceLayout'
import AnalysisView from '@/features/workspace/views/AnalysisView'
import ExpensesView from '@/features/workspace/views/ExpensesView'
import MembersView from '@/features/workspace/views/MembersView'
import SettingsView from '@/features/workspace/views/SettingsView'
import TimelineView from '@/features/workspace/views/TimelineView'
import { AppLayout } from '@/layouts/AppLayout'
import { AuthLayout } from '@/layouts/AuthLayout'
import CreateTripPage from '@/pages/CreateTripPage'
import JoinTripPage from '@/pages/JoinTripPage'
import LandingPage from '@/pages/LandingPage'
import LoginPage from '@/pages/LoginPage'
import NotFoundPage from '@/pages/NotFoundPage'
import SignupPage from '@/pages/SignupPage'
import TripsPage from '@/pages/TripsPage'

// The canvas pulls in React Flow, so it loads only when a trip's canvas is opened.
const CanvasView = lazy(() => import('@/features/workspace/views/CanvasView'))

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<GuestOnlyRoute />}>
            <Route element={<AuthLayout />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
            </Route>
          </Route>

          {/* Pages with the site header/footer */}
          <Route element={<AppLayout />}>
            <Route index element={<LandingPage />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/trips" element={<TripsPage />} />
              <Route path="/trips/new" element={<CreateTripPage />} />
              {/* Invite links: signed-out visitors are sent to /login?next=/join/CODE and resume here. */}
              <Route path="/join/:code" element={<JoinTripPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* The trip workspace has its own compact shell (no site footer) so the canvas gets the space. */}
          <Route element={<ProtectedRoute />}>
            <Route path="/trip/:tripId" element={<TripWorkspaceLayout />}>
              {/* Views that need the itinerary wait for it here (the RouteProvider is in the workspace shell). */}
              <Route element={<RouteLayout />}>
                <Route index element={<CanvasView />} />
                <Route path="timeline" element={<TimelineView />} />
                {/* Members shows joining/leaving stops, so it reads the same itinerary. */}
                <Route path="members" element={<MembersView />} />
                {/* Expenses name their stop / journey and can be linked to one. */}
                <Route path="expenses" element={<ExpensesView />} />
                {/* The trip report includes the travel recap and estimates per stop / journey. */}
                <Route path="analysis" element={<AnalysisView />} />
              </Route>
              <Route path="settings" element={<SettingsView />} />
              <Route element={<RouteLayout />}>
                <Route path="*" element={<CanvasView />} />
              </Route>
            </Route>
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

