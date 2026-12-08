import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useChosenCanvasOrientation } from '@/lib/canvasOrientation'
import { GuidedTour } from './GuidedTour'
import { TourContext, type TourContextValue } from './tourContext'
import { TourInvite } from './TourInvite'
import { browserStore, readTourPref, writeTourPref } from './tourPrefs'
import { pathForView, TOUR_STEPS, viewOfPath } from './tourSteps'

type Run = { index: number; navigated: boolean; returnTo: string }

/**
 * Owns the guided tour for one trip workspace: the first-visit invitation (per user, in
 * localStorage), the current step, and moving between views. The tour only navigates
 * and highlights; it never edits trip data.
 */
export function TourProvider({ tripId, userId, children }: { tripId: string; userId: string; children: ReactNode }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [inviteOpen, setInviteOpen] = useState(() => readTourPref(browserStore(), userId) === null)
  const [run, setRun] = useState<Run | null>(null)
  const layoutChosen = useChosenCanvasOrientation() !== null
  const view = viewOfPath(location.pathname, tripId)
  const step = run ? TOUR_STEPS[run.index] : undefined

  // Show the step's view (replace: the tour should not fill the history with its hops).
  useEffect(() => {
    if (step && view !== step.view) void navigate(pathForView(tripId, step.view), { replace: true })
  }, [step, view, tripId, navigate])

  const start = useCallback(() => {
    setInviteOpen(false)
    setRun({ index: 0, navigated: view !== TOUR_STEPS[0]!.view, returnTo: view === 'other' ? pathForView(tripId, 'canvas') : location.pathname })
  }, [view, tripId, location.pathname])

  const goTo = useCallback(
    (index: number) => {
      const next = TOUR_STEPS[index]
      if (!next) return
      setRun((r) => (r ? { ...r, index, navigated: next.view !== view } : r))
    },
    [view],
  )

  const finish = useCallback(
    (completed: boolean) => {
      if (completed) writeTourPref(browserStore(), userId, 'completed')
      // Back to where the tour was started from.
      if (run) void navigate(run.returnTo, { replace: true })
      setRun(null)
    },
    [navigate, userId, run],
  )

  const value = useMemo<TourContextValue>(() => ({ start, running: run !== null }), [start, run])

  return (
    <TourContext.Provider value={value}>
      {children}
      <TourInvite
        // Wait until this device's layout question (phone / computer) has been answered.
        open={inviteOpen && run === null && layoutChosen}
        onStart={() => {
          writeTourPref(browserStore(), userId, 'started')
          start()
        }}
        onDismiss={() => {
          // The native dialog also reports "close" when we hide it after "Take me on a tour".
          if (!inviteOpen || run !== null) return
          writeTourPref(browserStore(), userId, 'dismissed')
          setInviteOpen(false)
        }}
      />
      {run && step && (
        <GuidedTour
          step={step}
          index={run.index}
          total={TOUR_STEPS.length}
          ready={view === step.view}
          settleMs={run.navigated ? 2500 : 250}
          onNext={() => (run.index === TOUR_STEPS.length - 1 ? finish(true) : goTo(run.index + 1))}
          onBack={() => goTo(run.index - 1)}
          onClose={() => finish(false)}
        />
      )}
    </TourContext.Provider>
  )
}
