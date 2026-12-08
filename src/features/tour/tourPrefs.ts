/**
 * Per-user tour preference, kept in this browser's localStorage (no database change).
 * 'started' / 'dismissed' are written when the invitation is answered, 'completed' when the
 * last step is finished. Any value means "don't invite again". Storage failures (private
 * mode, quota, disabled storage) are swallowed: the tour is optional and must never break
 * the workspace.
 */
export type TourPref = 'started' | 'dismissed' | 'completed'

type ReadStore = Pick<Storage, 'getItem'>
type WriteStore = Pick<Storage, 'setItem'>

export const tourPrefKey = (userId: string) => `tripsplit:tour:v1:${userId}`

export function readTourPref(store: ReadStore | null, userId: string): TourPref | null {
  if (!store) return null
  try {
    const v = store.getItem(tourPrefKey(userId))
    return v === 'started' || v === 'dismissed' || v === 'completed' ? v : null
  } catch {
    return null
  }
}

export function writeTourPref(store: WriteStore | null, userId: string, pref: TourPref): void {
  if (!store) return
  try {
    store.setItem(tourPrefKey(userId), pref)
  } catch {
    // Not fatal: the invitation may simply appear again on another visit.
  }
}

/** The browser's localStorage, or null where it is unavailable. */
export function browserStore(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}
