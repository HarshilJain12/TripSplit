import { createContext, useContext } from 'react'

/** Callbacks that custom nodes/edges need, passed via context so node data stays plain and stable. */
export type CanvasActions = {
  canEdit: boolean
  busy: boolean
  /** Respect prefers-reduced-motion and the user's own switch. */
  animate: boolean
  onInsertAfter: (stopId: string) => void
  onSelectStop: (stopId: string) => void
  onSelectLeg: (legId: string) => void
  onSelectGroup: (groupId: string) => void
  /** Expand/collapse is personal: stored on this device only, never in the database. */
  onToggleGroup: (groupId: string) => void
  /** Add a stop at the end of a group. */
  onAddToGroup: (groupId: string) => void
}

export const CanvasActionsContext = createContext<CanvasActions>({
  canEdit: false,
  busy: false,
  animate: false,
  onInsertAfter: () => {},
  onSelectStop: () => {},
  onSelectLeg: () => {},
  onSelectGroup: () => {},
  onToggleGroup: () => {},
  onAddToGroup: () => {},
})

export function useCanvasActions(): CanvasActions {
  return useContext(CanvasActionsContext)
}
