import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { buildRouteModel, type RouteSnapshot } from '@/domain/route'
import { TripServiceError } from '@/features/trips/messages'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { errorText } from '@/hooks/useAsyncData'
import { supabase } from '@/lib/supabase'
import { beginWrite, trackChannel } from '@/lib/syncStatus'
import * as api from '@/services/route'
import { RouteContext, type Result, type RouteContextValue } from './routeContext'

type State = { snapshot: RouteSnapshot | null; error: string | null; loading: boolean }

/**
 * Owns the itinerary for one trip and shares it between the Canvas and the
 * Timeline, so both views always show the same persisted data.
 *
 *  - First open: if the trip has no route yet, `ensure_route` creates
 *    Origin -> Destination -> Return (idempotent; safe if two members race).
 *  - Writes are NOT optimistic: we call the server, then re-read the whole
 *    snapshot, so the screen only ever shows what the database accepted.
 *  - A stale write (someone else changed the route first) is rejected by the
 *    server; we reload and tell the user.
 *  - Realtime (this trip's four route tables only) + a refetch when the tab
 *    becomes visible keep collaborators in sync.
 */
export function RouteProvider({ children }: { children: ReactNode }) {
  const { trip, me } = useTripWorkspace()
  const tripId = trip.id
  const [state, setState] = useState<State>({ snapshot: null, error: null, loading: true })
  const [attempt, setAttempt] = useState(0)
  const [pending, setPending] = useState(0)
  const latest = useRef(0)
  const snapshotRef = useRef<RouteSnapshot | null>(null)

  useEffect(() => {
    snapshotRef.current = state.snapshot
  }, [state.snapshot])

  const fetchRoute = useCallback(async () => {
    let snap = await api.getRoute(tripId)
    if (!snap.initialized) {
      await api.ensureRoute(tripId)
      snap = await api.getRoute(tripId)
    }
    return snap
  }, [tripId])

  // Initial load and explicit retry.
  useEffect(() => {
    const id = ++latest.current
    fetchRoute()
      .then((snapshot) => {
        if (id === latest.current) setState({ snapshot, error: null, loading: false })
      })
      .catch((e: unknown) => {
        if (id === latest.current) setState({ snapshot: null, error: errorText(e), loading: false })
      })
  }, [fetchRoute, attempt])

  // Quiet refresh: never flashes a spinner and never replaces good data with an error.
  const reload = useCallback(async () => {
    const id = ++latest.current
    try {
      const snapshot = await fetchRoute()
      if (id === latest.current) setState({ snapshot, error: null, loading: false })
    } catch {
      /* keep what we have */
    }
  }, [fetchRoute])

  useEffect(() => {
    let timer: number | undefined
    const soon = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void reload(), 250)
    }
    const channel = supabase.channel(`trip-route:${tripId}`)
    for (const table of ['stops', 'legs', 'stop_layout', 'trip_routes', 'location_groups', 'group_layout']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `trip_id=eq.${tripId}` }, soon)
    }
    // Back from a dropped connection: events may have been missed, so re-read.
    const tracked = trackChannel(`route:${tripId}`, soon)
    channel.subscribe(tracked.onStatus)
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
    setState({ snapshot: null, error: null, loading: true })
    setAttempt((n) => n + 1)
  }, [])

  /** Runs one write, re-reads the route, and converts any failure into a message. */
  const run = useCallback(
    async <T,>(op: (revision: number) => Promise<T>): Promise<Result<T>> => {
      const snap = snapshotRef.current
      if (!snap) return { ok: false, error: 'The route is still loading. Try again in a moment.' }
      setPending((n) => n + 1)
      const end = beginWrite()
      try {
        const value = await op(snap.revision)
        end(true)
        await reload()
        return { ok: true, value }
      } catch (e) {
        end(false)
        // Our copy was stale (or the row vanished): pull the latest so the user can retry on it.
        if (e instanceof TripServiceError && e.conflict) await reload()
        return { ok: false, error: errorText(e) }
      } finally {
        setPending((n) => n - 1)
      }
    },
    [reload],
  )

  const canEdit = me?.status === 'active' && trip.status !== 'completed'

  const value = useMemo<RouteContextValue>(
    () => ({
      tripId,
      status: state.loading ? 'loading' : state.snapshot ? 'ready' : 'error',
      error: state.error,
      snapshot: state.snapshot,
      model: state.snapshot ? buildRouteModel(state.snapshot) : null,
      canEdit,
      busy: pending > 0,
      retry,
      insertStop: (input) => run((rev) => api.insertStop(tripId, rev, input)),
      deleteStop: (stopId) => run((rev) => api.deleteStop(tripId, rev, stopId)),
      moveStop: (stopId, direction) => run((rev) => api.moveStop(tripId, rev, stopId, direction)),
      setStopSection: (stopId, section) => run((rev) => api.setStopSection(tripId, rev, stopId, section)),
      // Without an explicit `expected`, the row as currently displayed is the base.
      updateStop: (stop, changes, expected) => run(() => api.updateStop(stop.id, changes, expected ?? api.currentValues(stop, changes))),
      updateLeg: (leg, changes, expected) => run(() => api.updateLeg(leg.id, changes, expected ?? api.currentValues(leg, changes))),
      setParticipants: (kind, id, mode, add, remove) => run(() => api.setParticipants(kind, id, mode, add, remove)),
      savePositions: (positions) => run(() => api.saveStopPositions(tripId, positions)),
      autoArrange: () => run(() => api.resetLayout(tripId)),
      createGroup: (input) => run((rev) => api.createGroup(tripId, rev, input)),
      setStopGroup: (stopId, groupId) => run((rev) => api.setStopGroup(tripId, rev, stopId, groupId)),
      ungroup: (groupId) => run((rev) => api.ungroup(tripId, rev, groupId)),
      moveGroup: (groupId, direction) => run((rev) => api.moveGroup(tripId, rev, groupId, direction)),
      setGroupSection: (groupId, section) => run((rev) => api.setGroupSection(tripId, rev, groupId, section)),
      updateGroup: (group, changes) => run(() => api.updateGroup(group, changes)),
      saveGroupPosition: (groupId, dx, dy) => run(() => api.saveGroupPosition(tripId, groupId, dx, dy)),
    }),
    [tripId, state, canEdit, pending, retry, run],
  )

  return <RouteContext.Provider value={value}>{children}</RouteContext.Provider>
}
