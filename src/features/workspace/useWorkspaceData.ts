import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { trackChannel } from '@/lib/syncStatus'
import { getTripWorkspace, type TripWorkspaceData } from '@/services/trips'
import { errorText } from '@/hooks/useAsyncData'

type State = {
  /** undefined = not loaded yet, null = not found / not a member */
  data: TripWorkspaceData | null | undefined
  error: string | null
  loading: boolean
}

/**
 * Loads one trip + members and keeps them fresh:
 *  - a targeted Realtime channel for THIS trip's rows only (trips, trip_members);
 *  - a refetch when the tab becomes visible again (covers missed events/reconnects).
 * Background refreshes never flash a spinner and never replace good data with an error.
 * The parent re-mounts this hook (key={tripId}) when the trip changes.
 */
export function useWorkspaceData(tripId: string) {
  const [state, setState] = useState<State>({ data: undefined, error: null, loading: true })
  const [attempt, setAttempt] = useState(0)
  // Only the newest request may write state, so a slow old response can't clobber a fresh one.
  const latest = useRef(0)

  // Initial load and explicit retries.
  useEffect(() => {
    const id = ++latest.current
    getTripWorkspace(tripId)
      .then((data) => {
        if (id === latest.current) setState({ data, error: null, loading: false })
      })
      .catch((e: unknown) => {
        if (id === latest.current) setState({ data: undefined, error: errorText(e), loading: false })
      })
  }, [tripId, attempt])

  // Quiet refresh used after our own writes and by realtime / visibility events.
  const reload = useCallback(async () => {
    const id = ++latest.current
    try {
      const data = await getTripWorkspace(tripId)
      if (id === latest.current) setState({ data, error: null, loading: false })
    } catch {
      /* keep showing what we have */
    }
  }, [tripId])

  useEffect(() => {
    let timer: number | undefined
    const soon = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void reload(), 250)
    }

    const tracked = trackChannel(`workspace:${tripId}`, soon)
    const channel = supabase
      .channel(`trip-workspace:${tripId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips', filter: `id=eq.${tripId}` }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_members', filter: `trip_id=eq.${tripId}` }, soon)
      .subscribe(tracked.onStatus)

    const onVisible = () => {
      if (document.visibilityState === 'visible') soon()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', soon)

    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', soon)
      tracked.dispose()
      void supabase.removeChannel(channel)
    }
  }, [tripId, reload])

  const retry = useCallback(() => {
    setState({ data: undefined, error: null, loading: true })
    setAttempt((n) => n + 1)
  }, [])

  return { ...state, reload, retry }
}
