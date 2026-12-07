import { createContext, useContext } from 'react'
import type { Trip } from '@/types/database'
import type { WorkspaceMember } from '@/services/trips'

export type WorkspaceContextValue = {
  trip: Trip
  members: WorkspaceMember[]
  /** The signed-in user's membership row (always present inside the workspace). */
  me: WorkspaceMember | null
  /** Active admin of this trip. UI hint only — the database enforces the real rule. */
  isAdmin: boolean
  /** Re-fetch trip + members (used after our own writes). */
  reload: () => Promise<void>
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

export function useTripWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) throw new Error('useTripWorkspace must be used inside the trip workspace')
  return ctx
}
