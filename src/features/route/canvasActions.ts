import { createContext, useContext } from 'react'

/** Callbacks that custom nodes/edges need, passed via context so node data stays plain and stable. */
export type CanvasActions = {
  canEdit: boolean
  busy: boolean
  onInsertAfter: (stopId: string) => void
  onSelectLeg: (legId: string) => void
}

export const CanvasActionsContext = createContext<CanvasActions>({
  canEdit: false,
  busy: false,
  onInsertAfter: () => {},
  onSelectLeg: () => {},
})

export function useCanvasActions(): CanvasActions {
  return useContext(CanvasActionsContext)
}
