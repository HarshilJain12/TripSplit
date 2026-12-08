import { createContext, useContext } from 'react'

export type TourContextValue = {
  /** Start (or restart) the guided tour from step 1. */
  start: () => void
  running: boolean
}

export const TourContext = createContext<TourContextValue | null>(null)

export function useTour(): TourContextValue {
  const ctx = useContext(TourContext)
  if (!ctx) throw new Error('useTour must be used inside <TourProvider>.')
  return ctx
}
