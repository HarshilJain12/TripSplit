import { createContext, useContext } from 'react'
import type { Leg, LocationGroup, RouteModel, RouteSection, RouteSnapshot, Stop } from '@/domain/route'
import type { GroupChanges, InsertStopInput, LegChanges, StopChanges } from '@/services/route'

/** Every mutation resolves to this: the UI shows `error` inline, never throws. */
export type Result<T = void> = { ok: true; value: T } | { ok: false; error: string }

export type RouteContextValue = {
  tripId: string
  status: 'loading' | 'ready' | 'error'
  error: string | null
  snapshot: RouteSnapshot | null
  model: RouteModel | null
  /** Active member of a trip that is not completed. UI hint only; the database enforces it. */
  canEdit: boolean
  /** A write is in flight. Controls disable themselves so nothing is double-submitted. */
  busy: boolean
  retry: () => void

  insertStop: (input: InsertStopInput) => Promise<Result<string>>
  deleteStop: (stopId: string) => Promise<Result>
  moveStop: (stopId: string, direction: 'earlier' | 'later') => Promise<Result>
  setStopSection: (stopId: string, section: RouteSection) => Promise<Result>
  /** `expected`: each changed column's value when the user started editing (field-level conflict check). */
  updateStop: (stop: Stop, changes: StopChanges, expected?: StopChanges) => Promise<Result>
  updateLeg: (leg: Leg, changes: LegChanges, expected?: LegChanges) => Promise<Result>
  setParticipants: (kind: 'stop' | 'leg', id: string, mode: 'all' | 'selected', add?: string[], remove?: string[]) => Promise<Result>
  savePositions: (positions: { stop_id: string; dx: number; dy: number }[]) => Promise<Result>
  autoArrange: () => Promise<Result>

  // Location groups (Phase 4)
  createGroup: (input: { name: string; firstStopId: string; lastStopId?: string | null; notes?: string | null }) => Promise<Result<string>>
  setStopGroup: (stopId: string, groupId: string | null) => Promise<Result>
  ungroup: (groupId: string) => Promise<Result>
  moveGroup: (groupId: string, direction: 'earlier' | 'later') => Promise<Result>
  setGroupSection: (groupId: string, section: RouteSection) => Promise<Result>
  updateGroup: (group: LocationGroup, changes: GroupChanges) => Promise<Result>
  saveGroupPosition: (groupId: string, dx: number, dy: number) => Promise<Result>
}

export const RouteContext = createContext<RouteContextValue | null>(null)

export function useRoute(): RouteContextValue {
  const ctx = useContext(RouteContext)
  if (!ctx) throw new Error('useRoute must be used inside <RouteProvider>')
  return ctx
}
